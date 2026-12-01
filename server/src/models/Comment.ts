import mongoose, { Document, Schema } from 'mongoose';

export interface IComment extends Document {
  documentId: mongoose.Types.ObjectId;
  threadId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  body: string;
  anchor?: {
    from: number;
    to: number;
    text: string;
  };
  resolved: boolean;
  mentions: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const commentSchema = new Schema<IComment>(
  {
    documentId: {
      type: Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    threadId: {
      type: Schema.Types.ObjectId,
      default: () => new mongoose.Types.ObjectId(),
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    body: {
      type: String,
      required: true,
      maxlength: 5000,
    },
    anchor: {
      from: Number,
      to: Number,
      text: String,
    },
    resolved: {
      type: Boolean,
      default: false,
    },
    mentions: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

commentSchema.index({ documentId: 1, threadId: 1 });

export default mongoose.model<IComment>('Comment', commentSchema);
