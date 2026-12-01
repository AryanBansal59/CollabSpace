import mongoose, { Document, Schema } from 'mongoose';

export interface IDocUpdate extends Document {
  documentId: mongoose.Types.ObjectId;
  update: Buffer;
  seq: number;
  origin?: string;
  createdAt: Date;
}

const docUpdateSchema = new Schema<IDocUpdate>(
  {
    documentId: {
      type: Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    update: {
      type: Buffer,
      required: true,
    },
    seq: {
      type: Number,
      required: true,
    },
    origin: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

// Compound index for efficient update retrieval in order
docUpdateSchema.index({ documentId: 1, seq: 1 });

export default mongoose.model<IDocUpdate>('DocUpdate', docUpdateSchema);
