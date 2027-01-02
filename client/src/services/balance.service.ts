import { apiRequest } from './api'

export interface MemberBalance {
  user: {
    id: string
    name: string
    email: string
  }
  totalPaid: number
  totalOwed: number
  netBalance: number
}

interface BalanceResponse {
  success: boolean
  message: string
  data: MemberBalance[]
}

export async function getGroupBalances(
  groupId: string,
  token: string,
): Promise<MemberBalance[]> {
  const response = await apiRequest<BalanceResponse>(
    `/groups/${groupId}/balances`,
    {
      method: 'GET',
      token,
    },
  )

  return response.data
}