import mongoose, { Document, Schema } from 'mongoose';

export type DocumentType = 'doc' | 'board';
export type PermissionRole = 'viewer' | 'commenter' | 'editor' | 'owner';

export interface IPermission {
  userId: mongoose.Types.ObjectId;
  role: PermissionRole;
}

export interface ICollabDocument extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId?: mongoose.Types.ObjectId;
  title: string;
  type: DocumentType;
  ownerId: mongoose.Types.ObjectId;
  permissions: IPermission[];
  icon?: string;
  coverImage?: string;
  isPublic: boolean;
  shareToken?: string;
  starredBy: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const permissionSchema = new Schema<IPermission>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  role: {
    type: String,
    enum: ['viewer', 'commenter', 'editor', 'owner'],
    required: true,
  },
});

const documentSchema = new Schema<ICollabDocument>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', default: null },
    title: {
      type: String,
      required: true,
      default: 'Untitled Document',
      trim: true,
      maxlength: 200,
    },
    type: {
      type: String,
      enum: ['doc', 'board'],
      default: 'doc',
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    permissions: [permissionSchema],
    icon: { type: String, default: null },
    coverImage: { type: String, default: null },
    isPublic: { type: Boolean, default: false },
    shareToken: { type: String },
    starredBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

// Index for quick lookup by owner
documentSchema.index({ ownerId: 1, updatedAt: -1 });
documentSchema.index({ workspaceId: 1 });
documentSchema.index(
  { shareToken: 1 },
  { unique: true, partialFilterExpression: { shareToken: { $type: 'string' } } }
);

export default mongoose.model<ICollabDocument>('Document', documentSchema);
