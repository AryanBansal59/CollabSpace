import { Router, Response } from 'express';
import Comment from '../models/Comment';
import { protect, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(protect);

// GET /api/comments?documentId=xxx — get all comments for a document
router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { documentId, resolved } = req.query;
    if (!documentId) {
      res.status(400).json({ success: false, message: 'documentId is required' });
      return;
    }

    const query: Record<string, unknown> = { documentId };
    if (resolved !== undefined) query.resolved = resolved === 'true';

    const comments = await Comment.find(query)
      .populate('userId', 'name email color avatar')
      .populate('mentions', 'name email')
      .sort({ createdAt: 1 });

    res.json({ success: true, data: comments });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/comments — create a comment
router.post('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { documentId, body: commentBody, anchor, threadId, mentions } = req.body;

    const comment = await Comment.create({
      documentId,
      userId: req.user!._id,
      body: commentBody,
      anchor,
      threadId,
      mentions: mentions || [],
    });

    await comment.populate('userId', 'name email color avatar');
    res.status(201).json({ success: true, data: comment });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/comments/:id/resolve — toggle resolve/unresolve a comment thread
router.patch('/:id/resolve', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const existing = await Comment.findById(req.params.id);
    if (!existing) {
      res.status(404).json({ success: false, message: 'Comment not found' });
      return;
    }
    existing.resolved = !existing.resolved;
    await existing.save();
    await existing.populate('userId', 'name email color avatar');
    res.json({ success: true, data: existing });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/comments/:id
router.delete('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const comment = await Comment.findById(req.params.id);
    if (!comment) {
      res.status(404).json({ success: false, message: 'Comment not found' });
      return;
    }
    if (comment.userId.toString() !== req.user!._id.toString()) {
      res.status(403).json({ success: false, message: 'You can only delete your own comments' });
      return;
    }
    await comment.deleteOne();
    res.json({ success: true, message: 'Comment deleted' });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
