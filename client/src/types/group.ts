export type GroupRole = 'ADMIN' | 'MEMBER'

export interface GroupUser {
  id: string
  name: string
  email: string
}

export interface GroupMember {
  groupId: string
  userId: string
  role: GroupRole
  joinedAt: string
  user: GroupUser
}

export interface Group {
  id: string
  name: string
  description: string | null
  createdById: string
  createdAt: string
  updatedAt: string
  members: GroupMember[]
}

export interface CreateGroupInput {
  name: string
  description?: string
}