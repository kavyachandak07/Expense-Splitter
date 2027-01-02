import { apiRequest } from './api'

export interface ExpenseUser {
    id: string
    name: string
    email: string
}

export interface ExpenseSplit {
    expenseId: string
    userId: string
    amount: number
    percentageBps: number | null
    user: ExpenseUser
}

export type ExpenseStatus =
    | 'PENDING_APPROVAL'
    | 'APPROVED'
    | 'REJECTED'

export type ExpenseApprovalStatus =
    | 'PENDING'
    | 'APPROVED'
    | 'REJECTED'

export interface ExpenseApproval {
    id: string
    expenseId: string
    userId: string
    status: ExpenseApprovalStatus
    decidedAt: string | null
    createdAt: string
    user: ExpenseUser
}

export interface Expense {
    id: string
    description: string
    totalAmount: number
    splitType: 'EQUAL' | 'EXACT' | 'PERCENTAGE'
    status: ExpenseStatus
    groupId: string
    paidById: string
    createdById: string
    expenseDate: string
    createdAt: string
    paidBy: ExpenseUser
    splits: ExpenseSplit[]
    approvals: ExpenseApproval[]
}

interface ExpensesResponse {
    success: boolean
    message: string
    data: Expense[]
}


export interface CreateExpensePayload {
    description: string
    totalAmount: number // Integer paise, not rupees
    paidById: string
    splitType: 'EQUAL' | 'EXACT' | 'PERCENTAGE'
    splits: {
        userId: string
        amount?: number
        percentageBps?: number
    }[]
}

export async function getGroupExpenses(
    groupId: string,
    token: string,
): Promise<Expense[]> {
    const response = await apiRequest<ExpensesResponse>(
        `/groups/${groupId}/expenses`,
        {
            method: 'GET',
            token,
        },
    )

    return response.data
}


export async function createExpense(
    groupId: string,
    payload: CreateExpensePayload,
    token: string,
): Promise<Expense> {
    const response = await apiRequest<{
        success: boolean
        message: string
        data: Expense
    }>(`/groups/${groupId}/expenses`, {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
    })

    return response.data
}

export async function updateExpense(
    groupId: string,
    expenseId: string,
    payload: CreateExpensePayload,
    token: string,
): Promise<Expense> {
    const response = await apiRequest<{
        success: boolean
        message: string
        data: Expense
    }>(`/groups/${groupId}/expenses/${expenseId}`, {
        method: 'PUT',
        token,
        body: JSON.stringify(payload),
    })

    return response.data
}

export async function archiveExpense(
    groupId: string,
    expenseId: string,
    token: string,
): Promise<Expense> {
    const response = await apiRequest<{
        success: boolean
        message: string
        data: Expense
    }>(`/groups/${groupId}/expenses/${expenseId}`, {
        method: 'DELETE',
        token,
    })

    return response.data
}

export async function decideExpenseApproval(
    groupId: string,
    expenseId: string,
    decision: 'APPROVED' | 'REJECTED',
    token: string,
): Promise<Expense> {
    const response = await apiRequest<{
        success: boolean
        message: string
        data: Expense
    }>(`/groups/${groupId}/expenses/${expenseId}/approval`, {
        method: 'POST',
        token,
        body: JSON.stringify({ decision }),
    })

    return response.data
}