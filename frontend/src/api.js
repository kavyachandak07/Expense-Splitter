const API_BASE_URL = 'http://localhost:5000/api';

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...options.headers
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || 'Something went wrong.');
    }

    return data;
}

export function getGroups() {
    return apiRequest('/groups');
}

export function getUsers() {
    return apiRequest('/users');
}

export function getExpenses() {
    return apiRequest('/expenses');
}

export function getGroupBalances(groupId) {
    return apiRequest(`/settlements/groups/${groupId}/balances`);
}

export function createExpense(expenseData) {
    return apiRequest('/expenses', {
        method: 'POST',
        body: JSON.stringify(expenseData)
    });
}

export function createGroup(groupData) {
    return apiRequest('/groups', {
        method: 'POST',
        body: JSON.stringify(groupData)
    });
}

export function getSettlementPlan(groupId) {
    return apiRequest(`/settlements/groups/${groupId}/plan`);
}

export function getSettlements(groupId) {
    return apiRequest(`/settlements?group_id=${groupId}`);
}

export function createSettlement(settlementData) {
    return apiRequest('/settlements', {
        method: 'POST',
        body: JSON.stringify(settlementData)
    });
}