export interface AuthResponse {
    token: string;
    userID: string;
    name: string;
    email: string;
}

export interface LoginRequest {
    email: string;
    password: string;
}

export interface SignupRequest {
    name: string;
    email: string;
    password: string;
    upiId: string;
}

export interface MemberBalanceReport {
    userID: string;
    username: string;
    owedPaise: number;
    paidPaise: number;
    settlementPaidPaise: number;
    settlementReceivedPaise: number;
    netBalancePaise: number;
}

export type GroupRole = 'ADMIN' | 'MEMBER' | string;

export interface Creategrouprequest {
    name: string;
}

export interface AddMemberRequest {
    email: string;
}

export interface GroupSummaryResponse {
    name: string;
    id: string;
    CurrentUserrole: GroupRole;
    createdby: string;
    createdat: string;
}

export interface GroupMemberResponse {
    userId: string;
    name: string;
    email: string;
    upiId: string;
    role: GroupRole;
    joinedAt: string;
}

export interface GroupDetailResponse {
    id: string;
    name: string;
    createdById: string;
    createdByName: string;
    createdAt: string;
    members: GroupMemberResponse[];
}