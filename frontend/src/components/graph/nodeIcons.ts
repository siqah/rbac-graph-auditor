import { Database, FileText, Shield, User, Users, type LucideIcon } from 'lucide-react';
import type { NodeType } from '../../lib/types';

export const NODE_TYPE_ICON: Record<NodeType, LucideIcon> = {
  USER: User,
  GROUP: Users,
  ROLE: Shield,
  POLICY: FileText,
  RESOURCE: Database,
};
