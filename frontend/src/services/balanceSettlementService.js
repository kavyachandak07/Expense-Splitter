import api from './api'

export const getGroupBalances = async (groupId) => {
  const response = await api.get(`/groups/${groupId}/balances`)
  return response.data
}

export const getSettlementPlan = async (groupId) => {
  const response = await api.get(`/groups/${groupId}/settlement-plan`)
  return response.data
}

export const recordSettlement = async (groupId, settlementData) => {
  const response = await api.post(
    `/groups/${groupId}/settlements`,
    settlementData
  )
  return response.data
}