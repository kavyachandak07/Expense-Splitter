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

export type SplitType = 'EQUAL' | 'EXACT' | 'PERCENT' | string;

export interface SplitItemRequest {
    userid: string;
    amountOwed?: number | null;
    shareBps?: number | null;
}

export interface CreateExpenseRequest {
    paidByUserid: string;
    Description: string;
    totalAmount: number;
    splittype: SplitType;
    splits: SplitItemRequest[];
}

export interface ExpenseSplitResponse {
    id: string;
    userid: string;
    userName: string;
    owedAmountPaise: number;
    shareBps: number | null;
}

export interface CreateExpenseResponse {
    id: string;
    groupid: string;
    paidByUserid: string;
    paidByName: string;
    Description: string;
    totalamount: number;
    splittype: SplitType;
    settlement: boolean;
    splits: ExpenseSplitResponse[];
}

export interface MemberBalanceReport {
    userID: string;
    username: string;
    owedPaise: number;
    paidPaise: number;
    settlementPaidPaise: number ;
    settlementReceivedPaise: number ;
    netBalancePaise: number;
}

export interface CreateSettlementRequest {
    fromUserId: string;
    toUserId: string;
    amountPaise: number;
}

export interface SettlementResponse {
    fromUserId: string;
    toUserId: string;
    fromUserName: string;
    toUserName: string;
    amountPaise: number;
}

export interface SettlementPlanResponse {
    groupId: string;
    totalSettlementPaise: number;
    transferCount: number;
    transfers: SettlementResponse[];
}

export interface SettlementRecordResponse {
    settlementId: string;
    groupId: string;
    fromUserId: string;
    fromUserName: string;
    toUserId: string;
    toUserName: string;
    amountPaise: number;
    createdAt: string;
}