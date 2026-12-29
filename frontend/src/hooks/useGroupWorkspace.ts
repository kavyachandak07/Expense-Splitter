import { useCallback, useEffect, useState } from 'react';
import { apiFetch, type StoredUser } from '../api/client';
import type {
    CreateExpenseResponse,
    GroupDetailResponse,
    GroupSummaryResponse,
    MemberBalanceReport,
    SettlementPlanResponse,
    SettlementRecordResponse,
} from '../types/splitter';

export function useGroupWorkspace(token: string | null, currentUser: StoredUser | null) {
    const [groups, setGroups] = useState<GroupSummaryResponse[]>([]);
    const [selectedGroupId, setSelectedGroupId] = useState('');
    const [groupDetail, setGroupDetail] = useState<GroupDetailResponse | null>(null);
    const [balances, setBalances] = useState<MemberBalanceReport[]>([]);
    const [expenses, setExpenses] = useState<CreateExpenseResponse[]>([]);
    const [plan, setPlan] = useState<SettlementPlanResponse | null>(null);
    const [settlements, setSettlements] = useState<SettlementRecordResponse[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const clearWorkspace = useCallback(() => {
        setGroups([]);
        setSelectedGroupId('');
        setGroupDetail(null);
        setBalances([]);
        setExpenses([]);
        setPlan(null);
        setSettlements([]);
        setError('');
    }, []);

    const fetchGroups = useCallback(
        async (preferredId?: string) => {
            const list = await apiFetch<GroupSummaryResponse[]>('/groups');
            setGroups(list);
            if (list.length === 0) {
                setSelectedGroupId('');
                setGroupDetail(null);
                setBalances([]);
                setExpenses([]);
                setPlan(null);
                setSettlements([]);
                return '';
            }
            const targetId =
                preferredId && list.some((g) => g.id === preferredId)
                    ? preferredId
                    : selectedGroupId && list.some((g) => g.id === selectedGroupId)
                        ? selectedGroupId
                        : list[0].id;
            setSelectedGroupId(targetId);
            return targetId;
        },
        [selectedGroupId]
    );

    const loadGroupWorkspace = useCallback(
        async (groupId: string) => {
            if (!groupId) return null;
            setError('');
            setLoading(true);
            try {
                const [detail, balanceList, expenseList, planData, settlementList] = await Promise.all([
                    apiFetch<GroupDetailResponse>(`/groups/${groupId}`),
                    apiFetch<MemberBalanceReport[]>(`/groups/${groupId}/balances`),
                    apiFetch<CreateExpenseResponse[]>(`/groups/${groupId}/expenses`),
                    apiFetch<SettlementPlanResponse>(`/groups/${groupId}/settlements/suggestions`),
                    apiFetch<SettlementRecordResponse[]>(`/groups/${groupId}/settlements`),
                ]);
                setGroupDetail(detail);
                setBalances(balanceList);
                setExpenses(expenseList);
                setPlan(planData);
                setSettlements(settlementList);
                return detail;
            } catch (err) {
                setError(err instanceof Error ? err.message : 'Could not load group');
                return null;
            } finally {
                setLoading(false);
            }
        },
        [currentUser?.userID]
    );

    useEffect(() => {
        if (!token) {
            clearWorkspace();
            return;
        }
        fetchGroups().catch((err) => {
            setError(err instanceof Error ? err.message : 'Could not load groups');
        });
    }, [token, fetchGroups, clearWorkspace]);

    useEffect(() => {
        if (!token || !selectedGroupId) return;
        loadGroupWorkspace(selectedGroupId);
    }, [token, selectedGroupId, loadGroupWorkspace]);

    return {
        groups,
        selectedGroupId,
        setSelectedGroupId,
        groupDetail,
        balances,
        expenses,
        plan,
        settlements,
        loading,
        setLoading,
        error,
        setError,
        fetchGroups,
        loadGroupWorkspace,
        clearWorkspace,
    };
}