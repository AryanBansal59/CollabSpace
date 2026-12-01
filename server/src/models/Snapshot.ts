import mongoose, { Document, Schema } from 'mongoose';

export interface ISnapshot extends Document {
  documentId: mongoose.Types.ObjectId;
  state: Buffer;
  version: number;
  label?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
}

const snapshotSchema = new Schema<ISnapshot>(
  {
    documentId: {
      type: Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    state: {
      type: Buffer,
      required: true,
    },
    version: {
      type: Number,
      required: true,
    },
    label: {
      type: String,
      default: null,
      maxlength: 100,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

snapshotSchema.index({ documentId: 1, version: -1 });

export default mongoose.model<ISnapshot>('Snapshot', snapshotSchema);
