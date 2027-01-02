
import { apiRequest } from './api'

export interface GroupMember {
    userId: string
    role: 'ADMIN' | 'MEMBER'
    user: {
        id: string
        name: string
        email: string
    }
}

export interface Group {
    id: string
    name: string
    description: string | null
    members: GroupMember[]
    _count: {
        expenses: number
    }
}

interface GroupsResponse {
    success: boolean
    message: string
    data: Group[]
}

interface GroupResponse {
    success: boolean
    message: string
    data: Group
}

interface GroupMemberResponse {
    success: boolean
    message: string
    data: GroupMember
}

interface CreateGroupPayload {
    name: string
    description?: string
}

interface AddGroupMemberPayload {
    email: string
}

export async function getUserGroups(token: string): Promise<Group[]> {
    const response = await apiRequest<GroupsResponse>('/groups', {
        method: 'GET',
        token,
    })

    return response.data
}

export async function createGroup(
    payload: CreateGroupPayload,
    token: string,
): Promise<Group> {
    const response = await apiRequest<GroupResponse>('/groups', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
    })

    return response.data
}

export async function getGroupById(
    groupId: string,
    token: string,
): Promise<Group> {
    const response = await apiRequest<GroupResponse>(`/groups/${groupId}`, {
        method: 'GET',
        token,
    })

    return response.data
}

export async function addGroupMember(
    groupId: string,
    payload: AddGroupMemberPayload,
    token: string,
): Promise<GroupMember> {
    const response = await apiRequest<GroupMemberResponse>(`/groups/${groupId}/members`, {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
    })

    return response.data
}

export async function leaveGroup(
    groupId: string,
    token: string,
): Promise<void> {
    await apiRequest<{ success: boolean; message: string }>(
        `/groups/${groupId}/leave`,
        {
            method: 'DELETE',
            token,
        },
    )
}