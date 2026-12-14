import { Router, Response } from 'express';
import { body, validationResult } from 'express-validator';
import crypto from 'crypto';
import mongoose from 'mongoose';
import CollabDocument from '../models/Document';
import Snapshot from '../models/Snapshot';
import DocUpdate from '../models/DocUpdate';
import User from '../models/User';
import { protect, AuthRequest } from '../middleware/auth';

const router = Router();

// ─── PUBLIC ROUTES (no auth required) ────────────────────────────────────────

// GET /api/documents/shared/:token — look up a document by its share token (no auth needed)
router.get('/shared/:token', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const doc = await CollabDocument.findOne({ shareToken: req.params.token })
      .populate('ownerId', 'name color');
    if (!doc) {
      res.status(404).json({ success: false, message: 'Share link not found or expired' });
      return;
    }
    if (!doc.isPublic) {
      res.status(403).json({ success: false, message: 'This document is private' });
      return;
    }
    res.json({ success: true, data: { _id: doc._id, title: doc.title, type: doc.type, ownerId: doc.ownerId } });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── PROTECTED ROUTES ─────────────────────────────────────────────────────────

// All subsequent routes are protected
router.use(protect);

// GET /api/documents — list all documents accessible to the user
router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!._id;
    const { type, workspaceId, search, filter, page = 1, limit = 20 } = req.query;

    const query: Record<string, unknown> = {
      $or: [
        { ownerId: userId },
        { 'permissions.userId': userId },
        { isPublic: true },
      ],
    };

    if (filter === 'starred') {
      query.starredBy = userId;
    } else if (filter === 'shared') {
      delete query.$or;
      query.ownerId = { $ne: userId };
      query['permissions.userId'] = userId;
    }

    if (type) query.type = type;
    if (workspaceId) query.workspaceId = new mongoose.Types.ObjectId(workspaceId as string);
    if (search) query.title = { $regex: search, $options: 'i' };

    const skip = (Number(page) - 1) * Number(limit);
    const total = await CollabDocument.countDocuments(query);
    const documents = await CollabDocument.find(query)
      .populate('ownerId', 'name email color avatar')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(Number(limit));

    res.json({
      success: true,
      data: documents,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / Number(limit)),
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/documents — create a new document
router.post(
  '/',
  [
    body('title').optional().trim().isLength({ max: 200 }),
    body('type').optional().isIn(['doc', 'board']),
  ],
  async (req: AuthRequest, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }

    try {
      const { title = 'Untitled Document', type = 'doc', workspaceId } = req.body;
      const userId = req.user!._id;

      const doc = await CollabDocument.create({
        title,
        type,
        ownerId: userId,
        workspaceId: workspaceId || null,
        permissions: [{ userId, role: 'owner' }],
      });

      await doc.populate('ownerId', 'name email color avatar');

      res.status(201).json({ success: true, data: doc });
    } catch (error: unknown) {
      const err = error as Error;
      res.status(500).json({ success: false, message: err.message });
    }
  }
);

// GET /api/documents/:id — get single document
router.get('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const doc = await CollabDocument.findById(req.params.id)
      .populate('ownerId', 'name email color avatar')
      .populate('permissions.userId', 'name email color avatar');

    if (!doc) {
      res.status(404).json({ success: false, message: 'Document not found' });
      return;
    }

    const userId = req.user!._id.toString();
    const hasAccess =
      doc.ownerId._id.toString() === userId ||
      doc.permissions.some((p) => p.userId._id?.toString() === userId) ||
      doc.isPublic;

    if (!hasAccess) {
      res.status(403).json({ success: false, message: 'Access denied' });
      return;
    }

    res.json({ success: true, data: doc });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/documents/:id — update document metadata
router.patch('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const doc = await CollabDocument.findById(req.params.id);
    if (!doc) {
      res.status(404).json({ success: false, message: 'Document not found' });
      return;
    }

    const userId = req.user!._id.toString();
    const permission = doc.permissions.find((p) => p.userId.toString() === userId);
    const isOwner = doc.ownerId.toString() === userId;
    const canEdit = isOwner || permission?.role === 'editor';

    if (!canEdit) {
      res.status(403).json({ success: false, message: 'Insufficient permissions' });
      return;
    }

    const { title, icon, coverImage, isPublic, workspaceId } = req.body;
    const updates: Record<string, unknown> = {};
    if (title !== undefined) updates.title = title;
    if (icon !== undefined) updates.icon = icon;
    if (coverImage !== undefined) updates.coverImage = coverImage;
    if (isPublic !== undefined) updates.isPublic = isPublic;
    if (workspaceId !== undefined) updates.workspaceId = workspaceId;

    const updated = await CollabDocument.findByIdAndUpdate(req.params.id, updates, { new: true })
      .populate('ownerId', 'name email color avatar');

    res.json({ success: true, data: updated });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/documents/:id/invite — invite a user by email
router.post('/:id/invite', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const doc = await CollabDocument.findById(req.params.id);
    if (!doc) {
      res.status(404).json({ success: false, message: 'Document not found' });
      return;
    }

    const requestingUserId = req.user!._id.toString();
    const isOwner = doc.ownerId.toString() === requestingUserId;
    const permission = doc.permissions.find((p) => p.userId.toString() === requestingUserId);
    if (!isOwner && permission?.role !== 'editor') {
      res.status(403).json({ success: false, message: 'Only owners and editors can invite collaborators' });
      return;
    }

    const { email, role = 'viewer' } = req.body;
    if (!email) {
      res.status(400).json({ success: false, message: 'Email is required' });
      return;
    }

    const invitedUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (!invitedUser) {
      res.status(404).json({ success: false, message: `No account found for "${email}". They must register first.` });
      return;
    }

    const invitedId = invitedUser._id.toString();

    if (doc.ownerId.toString() === invitedId) {
      res.status(400).json({ success: false, message: 'That user is already the owner' });
      return;
    }

    const existing = doc.permissions.find((p) => p.userId.toString() === invitedId);
    if (existing) {
      existing.role = role as 'viewer' | 'editor';
    } else {
      doc.permissions.push({ userId: invitedUser._id as mongoose.Types.ObjectId, role });
    }
    await doc.save();
    await doc.populate('permissions.userId', 'name email color avatar');

    res.json({ success: true, message: `${invitedUser.name} invited as ${role}`, permissions: doc.permissions });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/documents/:id/permissions — update sharing permissions
router.patch('/:id/permissions', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const doc = await CollabDocument.findById(req.params.id);
    if (!doc) {
      res.status(404).json({ success: false, message: 'Document not found' });
      return;
    }

    if (doc.ownerId.toString() !== req.user!._id.toString()) {
      res.status(403).json({ success: false, message: 'Only the owner can change permissions' });
      return;
    }

    const { permissions } = req.body;
    doc.permissions = permissions;
    await doc.save();

    res.json({ success: true, data: doc });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/documents/:id/star — toggle star for current user
router.post('/:id/star', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const doc = await CollabDocument.findById(req.params.id);
    if (!doc) {
      res.status(404).json({ success: false, message: 'Document not found' });
      return;
    }

    const userId = req.user!._id;
    const userIdStr = userId.toString();
    const isStarred = doc.starredBy.some((id) => id.toString() === userIdStr);

    if (isStarred) {
      doc.starredBy = doc.starredBy.filter((id) => id.toString() !== userIdStr);
    } else {
      doc.starredBy.push(userId);
    }
    await doc.save();

    res.json({ success: true, starred: !isStarred, starredBy: doc.starredBy });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/documents/:id/share — generate a share token
router.post('/:id/share', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const doc = await CollabDocument.findById(req.params.id);
    if (!doc) {
      res.status(404).json({ success: false, message: 'Document not found' });
      return;
    }
    if (doc.ownerId.toString() !== req.user!._id.toString()) {
      res.status(403).json({ success: false, message: 'Only the owner can generate share links' });
      return;
    }

    if (!doc.shareToken) {
      doc.shareToken = crypto.randomBytes(16).toString('hex');
      await doc.save();
    }

    res.json({
      success: true,
      shareUrl: `${process.env.CLIENT_URL}/share/${doc.shareToken}`,
      shareToken: doc.shareToken,
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/documents/:id
router.delete('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const doc = await CollabDocument.findById(req.params.id);
    if (!doc) {
      res.status(404).json({ success: false, message: 'Document not found' });
      return;
    }
    if (doc.ownerId.toString() !== req.user!._id.toString()) {
      res.status(403).json({ success: false, message: 'Only the owner can delete this document' });
      return;
    }

    await doc.deleteOne();
    // Clean up updates and snapshots
    await DocUpdate.deleteMany({ documentId: req.params.id });
    await Snapshot.deleteMany({ documentId: req.params.id });

    res.json({ success: true, message: 'Document deleted' });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/documents/:id/snapshots — get version history
router.get('/:id/snapshots', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const snapshots = await Snapshot.find({ documentId: req.params.id })
      .populate('createdBy', 'name email color')
      .sort({ version: -1 })
      .limit(50);

    res.json({ success: true, data: snapshots });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/documents/:id/snapshots — create a named snapshot
router.post('/:id/snapshots', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { label, state } = req.body;

    const lastSnapshot = await Snapshot.findOne({ documentId: req.params.id }).sort({ version: -1 });
    const version = lastSnapshot ? lastSnapshot.version + 1 : 1;

    const snapshot = await Snapshot.create({
      documentId: req.params.id,
      state: Buffer.from(state, 'base64'),
      version,
      label,
      createdBy: req.user!._id,
    });

    await snapshot.populate('createdBy', 'name email color');
    res.status(201).json({ success: true, data: snapshot });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/documents/:id/restore — restore from snapshot
router.post('/:id/restore', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { snapshotId } = req.body;
    const snapshot = await Snapshot.findById(snapshotId);

    if (!snapshot) {
      res.status(404).json({ success: false, message: 'Snapshot not found' });
      return;
    }

    // Clear current updates and replace with snapshot state
    await DocUpdate.deleteMany({ documentId: req.params.id });

    res.json({ success: true, message: 'Document restored from snapshot', state: snapshot.state.toString('base64') });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
