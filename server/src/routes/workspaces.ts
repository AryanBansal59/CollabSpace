import { Router, Response } from 'express';
import { body, validationResult } from 'express-validator';
import Workspace from '../models/Workspace';
import { protect, AuthRequest } from '../middleware/auth';

const router = Router();

router.use(protect);

// GET /api/workspaces — list user's workspaces
router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!._id;
    const workspaces = await Workspace.find({
      $or: [{ ownerId: userId }, { memberIds: userId }],
    }).populate('ownerId', 'name email color avatar')
      .populate('memberIds', 'name email color avatar')
      .sort({ updatedAt: -1 });

    res.json({ success: true, data: workspaces });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/workspaces — create a workspace
router.post(
  '/',
  [body('name').trim().isLength({ min: 1, max: 100 }).withMessage('Name is required')],
  async (req: AuthRequest, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }

    try {
      const { name, description } = req.body;
      const userId = req.user!._id;

      const workspace = await Workspace.create({
        name,
        description,
        ownerId: userId,
        memberIds: [userId],
        folders: [],
      });

      await workspace.populate('ownerId', 'name email color avatar');
      res.status(201).json({ success: true, data: workspace });
    } catch (error: unknown) {
      const err = error as Error;
      res.status(500).json({ success: false, message: err.message });
    }
  }
);

// GET /api/workspaces/:id
router.get('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspace = await Workspace.findById(req.params.id)
      .populate('ownerId', 'name email color avatar')
      .populate('memberIds', 'name email color avatar');

    if (!workspace) {
      res.status(404).json({ success: false, message: 'Workspace not found' });
      return;
    }

    const userId = req.user!._id.toString();
    const isMember =
      workspace.ownerId._id.toString() === userId ||
      workspace.memberIds.some((m) => m._id?.toString() === userId);

    if (!isMember) {
      res.status(403).json({ success: false, message: 'Access denied' });
      return;
    }

    res.json({ success: true, data: workspace });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/workspaces/:id — update workspace
router.patch('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspace = await Workspace.findById(req.params.id);
    if (!workspace) {
      res.status(404).json({ success: false, message: 'Workspace not found' });
      return;
    }
    if (workspace.ownerId.toString() !== req.user!._id.toString()) {
      res.status(403).json({ success: false, message: 'Only the owner can update this workspace' });
      return;
    }

    const { name, description, folders } = req.body;
    if (name) workspace.name = name;
    if (description !== undefined) workspace.description = description;
    if (folders) workspace.folders = folders;
    await workspace.save();

    res.json({ success: true, data: workspace });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/workspaces/:id
router.delete('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspace = await Workspace.findById(req.params.id);
    if (!workspace) {
      res.status(404).json({ success: false, message: 'Workspace not found' });
      return;
    }
    if (workspace.ownerId.toString() !== req.user!._id.toString()) {
      res.status(403).json({ success: false, message: 'Only the owner can delete this workspace' });
      return;
    }

    await workspace.deleteOne();
    res.json({ success: true, message: 'Workspace deleted' });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
