import mongoose, { Document, Schema } from 'mongoose';

export interface IFolder {
  name: string;
  documentIds: mongoose.Types.ObjectId[];
}

export interface IWorkspace extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  ownerId: mongoose.Types.ObjectId;
  memberIds: mongoose.Types.ObjectId[];
  folders: IFolder[];
  icon?: string;
  createdAt: Date;
  updatedAt: Date;
}

const folderSchema = new Schema<IFolder>({
  name: { type: String, required: true, maxlength: 100 },
  documentIds: [{ type: Schema.Types.ObjectId, ref: 'Document' }],
});

const workspaceSchema = new Schema<IWorkspace>(
  {
    name: {
      type: String,
      required: [true, 'Workspace name is required'],
      trim: true,
      maxlength: 100,
    },
    description: {
      type: String,
      default: null,
      maxlength: 500,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    memberIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    folders: [folderSchema],
    icon: { type: String, default: null },
  },
  { timestamps: true }
);

workspaceSchema.index({ ownerId: 1 });
workspaceSchema.index({ memberIds: 1 });

export default mongoose.model<IWorkspace>('Workspace', workspaceSchema);
