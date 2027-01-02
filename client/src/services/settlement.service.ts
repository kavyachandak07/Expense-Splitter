
import { apiRequest } from './api'

export interface SettlementSuggestion {
    from: {
        id: string
        name: string
    }
    to: {
        id: string
        name: string
    }
    amount: number
}

interface SettlementSuggestionsResponse {
    success: boolean
    message: string
    data: SettlementSuggestion[]
}

export async function getSettlementSuggestions(
    groupId: string,
    token: string,
): Promise<SettlementSuggestion[]> {
    const response = await apiRequest<SettlementSuggestionsResponse>(
        `/groups/${groupId}/settlements/suggestions`,
        {
            method: 'GET',
            token,
        },
    )

    return response.data
}

export interface CreateSettlementPayload {
    receivedById: string
    amount: number
    note?: string
}

export interface RecordedSettlement {
    id: string
    amount: number
    note: string | null
    paidBy: {
        id: string
        name: string
    }
    receivedBy: {
        id: string
        name: string
    }
}

interface CreateSettlementResponse {
    success: boolean
    message: string
    data: RecordedSettlement
}

export async function createSettlement(
    groupId: string,
    payload: CreateSettlementPayload,
    token: string,
): Promise<RecordedSettlement> {
    const response = await apiRequest<CreateSettlementResponse>(
        `/groups/${groupId}/settlements`,
        {
            method: 'POST',
            token,
            body: JSON.stringify(payload),
        },
    )

    return response.data
}


export interface PendingSettlement {
    id: string
    groupId: string
    amount: number
    note: string | null
    status: 'PENDING' | 'CONFIRMED' | 'REJECTED'
    createdAt: string
    paidBy: {
        id: string
        name: string
    }
    receivedBy: {
        id: string
        name: string
    }
}

interface PendingSettlementsResponse {
    success: boolean
    message: string
    data: PendingSettlement[]
}

export async function getPendingSettlements(
    groupId: string,
    token: string,
): Promise<PendingSettlement[]> {
    const response = await apiRequest<PendingSettlementsResponse>(
        `/groups/${groupId}/settlements/pending`,
        {
            method: 'GET',
            token,
        },
    )

    return response.data
}

export async function decideSettlement(
    groupId: string,
    settlementId: string,
    decision: 'CONFIRMED' | 'REJECTED',
    token: string,
): Promise<PendingSettlement> {
    const response = await apiRequest<{
        success: boolean
        message: string
        data: PendingSettlement
    }>(
        `/groups/${groupId}/settlements/${settlementId}/decision`,
        {
            method: 'PATCH',
            token,
            body: JSON.stringify({ decision }),
        },
    )

    return response.data
}

export async function getAllPendingSettlements(
    token: string,
): Promise<PendingSettlement[]> {
    const response = await apiRequest<PendingSettlementsResponse>(
        '/settlements/pending',
        {
            method: 'GET',
            token,
        },
    )

    return response.data
}

export interface SettlementHistoryItem {
    id: string
    groupId: string
    amount: number
    note: string | null
    status: 'PENDING' | 'CONFIRMED' | 'REJECTED'
    createdAt: string
    settledAt: string | null
    paidBy: {
        id: string
        name: string
    }
    receivedBy: {
        id: string
        name: string
    }
}

interface SettlementHistoryResponse {
    success: boolean
    message: string
    data: SettlementHistoryItem[]
}

export async function getSettlementHistory(
    groupId: string,
    token: string,
): Promise<SettlementHistoryItem[]> {
    const response = await apiRequest<SettlementHistoryResponse>(
        `/settlements/${groupId}/history`,
        {
            method: 'GET',
            token,
        },
    )

    return response.data
}