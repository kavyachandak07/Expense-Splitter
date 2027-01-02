import { useEffect, useRef, useState } from 'react'
import { useAuth } from './context/AuthContext'
import Login from './pages/Login'
import Register from './pages/Register'
import VerifyEmail from './pages/VerifyEmail'
import {
  getUserGroups,
  createGroup,
  getGroupById,
  addGroupMember,
  leaveGroup,
} from './services/group.service'
import type { Group } from './services/group.service'
import {
  getGroupExpenses,
  createExpense,
  updateExpense,
  archiveExpense,
  decideExpenseApproval,
} from './services/expense.service'

import type {
  Expense,
  CreateExpensePayload,
} from './services/expense.service'
import { getGroupBalances } from './services/balance.service'
import {
  getSettlementSuggestions,
  createSettlement,
  getAllPendingSettlements,
  decideSettlement,
  getSettlementHistory,
} from './services/settlement.service'

import type {
  SettlementSuggestion,
  PendingSettlement,
  SettlementHistoryItem,
} from './services/settlement.service'
const navigation = [
  { label: 'Dashboard', symbol: 'D', active: true },
  { label: 'My Groups', symbol: 'G', active: false },
  { label: 'Expenses', symbol: 'E', active: false },
  { label: 'Settle Up', symbol: 'S', active: false },
]

function App() {
  const { user, token, isAuthenticated, logout } = useAuth()

  const [authPage, setAuthPage] = useState<
    'login' | 'register' | 'verify'
  >(() => {
    return new URLSearchParams(window.location.search).has('token')
      ? 'verify'
      : 'login'
  })
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const savedTheme = localStorage.getItem('theme')
    return savedTheme === 'dark' ? 'dark' : 'light'
  })
  const [myBalances, setMyBalances] = useState({
    owed: 0,
    owe: 0,
  })
  const expenseHistoryRef = useRef<HTMLElement>(null)
  const shouldScrollToExpenseHistory = useRef(false)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    localStorage.setItem('theme', theme)
  }, [theme])
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [activePage, setActivePage] = useState('Dashboard')
  const [groups, setGroups] = useState<Group[]>([])
  const [groupName, setGroupName] = useState('')
  const [groupDescription, setGroupDescription] = useState('')
  const [selectedGroupId, setSelectedGroupId] = useState('')
  const [newMemberEmail, setNewMemberEmail] = useState('')
  const [groupError, setGroupError] = useState<string | null>(null)
  const [groupSuccess, setGroupSuccess] = useState<string | null>(null)
  const [isCreatingGroup, setIsCreatingGroup] = useState(false)
  const [isAddingMember, setIsAddingMember] = useState(false)
  const [isLeavingGroup, setIsLeavingGroup] = useState(false)
  const [expenses, setExpenses] = useState<Expense[]>([])

  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null)
  const [selectedExpenseGroup, setSelectedExpenseGroup] = useState('')
  const [expenseDescription, setExpenseDescription] = useState('')
  const [expenseAmount, setExpenseAmount] = useState('0.00')
  const [expensePayer, setExpensePayer] = useState('')
  const [expenseSplitType, setExpenseSplitType] = useState<
    'EQUAL' | 'EXACT' | 'PERCENTAGE'
  >('EQUAL')
  const [expenseSplitValues, setExpenseSplitValues] = useState<
    Record<string, string>
  >({})
  const [expenseError, setExpenseError] = useState<string | null>(null)
  const [isCreatingExpense, setIsCreatingExpense] = useState(false)
  const [expenseSuccess, setExpenseSuccess] = useState<string | null>(null)
  const [processingApprovalId, setProcessingApprovalId] = useState<string | null>(null)
  const [approvalError, setApprovalError] = useState<string | null>(null)

  const [isDashboardLoading, setIsDashboardLoading] = useState(false)
  const [dashboardError, setDashboardError] = useState<string | null>(null)
  const [selectedSettlementGroup, setSelectedSettlementGroup] = useState('')
  const [settlementSuggestions, setSettlementSuggestions] = useState<
    SettlementSuggestion[]
  >([])
  const [settlementHistory, setSettlementHistory] = useState<
    SettlementHistoryItem[]
  >([])
  const [isSettlementHistoryLoading, setIsSettlementHistoryLoading] =
    useState(false)
  const [settlementHistoryError, setSettlementHistoryError] =
    useState<string | null>(null)
  const [isSettlementLoading, setIsSettlementLoading] = useState(false)
  const [settlementError, setSettlementError] = useState<string | null>(null)
  const [settlementSuccess, setSettlementSuccess] = useState<string | null>(null)
  const [settlementAmount, setSettlementAmount] = useState('')
  const [settlementNote, setSettlementNote] = useState('')
  const [recordingSettlementId, setRecordingSettlementId] = useState<string | null>(null)
  const [activeSettlementId, setActiveSettlementId] = useState<string | null>(null)
  const [pendingSettlements, setPendingSettlements] = useState<PendingSettlement[]>([])
  const [processingSettlementId, setProcessingSettlementId] = useState<string | null>(null)
  const [pendingSettlementError, setPendingSettlementError] = useState<string | null>(null)
  useEffect(() => {
    if (!token) return

    let isMounted = true

    async function loadDashboardData() {
      try {
        setIsDashboardLoading(true)
        setDashboardError(null)

        // 1. Fetch groups belonging to the authenticated user.
        const userGroups = await getUserGroups(token!)

        if (!isMounted) return

        setGroups(userGroups)

        // 2. Fetch expenses from each group.
        const expenseResults = await Promise.all(
          userGroups.map((group) => getGroupExpenses(group.id, token!)),
        )

        if (!isMounted) return

        // 3. Combine and sort all group expenses.
        const allExpenses = expenseResults
          .flat()
          .sort(
            (a, b) =>
              new Date(b.expenseDate).getTime() -
              new Date(a.expenseDate).getTime(),
          )

        setExpenses(allExpenses)
        // 4. Fetch balances for every group.
        const balanceResults = await Promise.all(
          userGroups.map((group) => getGroupBalances(group.id, token!)),
        )
        if (!isMounted) return

        // 5. Extract the logged-in user's balance from each group.
        const userBalances = balanceResults
          .flat()
          .filter((balance) => balance.user.id === user!.id)

        // 6. Aggregate positive and negative balances separately.
        const owed = userBalances.reduce(
          (total, balance) =>
            total + Math.max(balance.netBalance, 0),
          0,
        )

        const owe = userBalances.reduce(
          (total, balance) =>
            total + Math.max(-balance.netBalance, 0),
          0,
        )

        setMyBalances({ owed, owe })
      } catch (error) {
        if (!isMounted) return

        setDashboardError(
          error instanceof Error
            ? error.message
            : 'Failed to load dashboard data',
        )
      } finally {
        if (isMounted) {
          setIsDashboardLoading(false)
        }
      }
    }

    loadDashboardData()

    return () => {
      isMounted = false
    }
  }, [token])

  useEffect(() => {
    // Reset account-specific UI state whenever the logged-in account changes.
    setActivePage('Dashboard')
    setIsMobileMenuOpen(false)

    setGroups([])
    setExpenses([])
    setMyBalances({ owed: 0, owe: 0 })

    setGroupName('')
    setGroupDescription('')
    setSelectedGroupId('')
    setNewMemberEmail('')
    setGroupError(null)
    setGroupSuccess(null)

    setEditingExpenseId(null)
    setSelectedExpenseGroup('')
    setExpenseDescription('')
    setExpenseAmount('0.00')
    setExpensePayer('')
    setExpenseSplitType('EQUAL')
    setExpenseSplitValues({})
    setExpenseError(null)
    setExpenseSuccess(null)
    setProcessingApprovalId(null)
    setApprovalError(null)

    setDashboardError(null)

    setSelectedSettlementGroup('')
    setSettlementSuggestions([])
    setSettlementHistory([])
    setIsSettlementHistoryLoading(false)
    setSettlementHistoryError(null)
    setSettlementError(null)
    setSettlementSuccess(null)
    setSettlementAmount('')
    setSettlementNote('')
    setRecordingSettlementId(null)
    setActiveSettlementId(null)
    setPendingSettlements([])
    setProcessingSettlementId(null)
    setPendingSettlementError(null)
  }, [user?.id])

  useEffect(() => {
    if (!token) return

    let isMounted = true

    async function loadPendingInbox() {
      try {
        setPendingSettlementError(null)

        const requests = await getAllPendingSettlements(token!)

        if (isMounted) {
          setPendingSettlements(requests)
        }
      } catch (error) {
        if (!isMounted) return

        setPendingSettlementError(
          error instanceof Error
            ? error.message
            : 'Failed to load pending requests',
        )
      } finally {
        if (isMounted) {
        }
      }
    }

    loadPendingInbox()

    return () => {
      isMounted = false
    }
  }, [token, user?.id])
  useEffect(() => {
    if (
      activePage !== 'Expenses' ||
      !shouldScrollToExpenseHistory.current
    ) {
      return
    }

    shouldScrollToExpenseHistory.current = false

    expenseHistoryRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }, [activePage])
  async function handleLoadSettlementSuggestions() {
    if (!token || !selectedSettlementGroup) return

    try {
      setIsSettlementLoading(true)
      setSettlementError(null)
      setSettlementSuggestions([])

      const suggestions = await getSettlementSuggestions(
        selectedSettlementGroup,
        token,
      )

      setSettlementSuggestions(suggestions)
    } catch (error) {
      setSettlementError(
        error instanceof Error
          ? error.message
          : 'Failed to load settlement suggestions',
      )
    } finally {
      setIsSettlementLoading(false)
    }
  }
  async function handleLoadSettlementHistory(
    groupId = selectedSettlementGroup,
  ) {
    if (!token || !groupId) return

    try {
      setIsSettlementHistoryLoading(true)
      setSettlementHistoryError(null)

      const history = await getSettlementHistory(groupId, token)

      setSettlementHistory(history)
    } catch (error) {
      setSettlementHistoryError(
        error instanceof Error
          ? error.message
          : 'Failed to load settlement history',
      )
    } finally {
      setIsSettlementHistoryLoading(false)
    }
  }
  async function handleLoadPendingSettlements() {
    if (!token) return

    try {
      setPendingSettlementError(null)

      const requests = await getAllPendingSettlements(token)

      setPendingSettlements(requests)
    } catch (error) {
      setPendingSettlementError(
        error instanceof Error
          ? error.message
          : 'Failed to load pending requests',
      )
    }
  }
  async function handleDecideSettlement(
    request: PendingSettlement,
    decision: 'CONFIRMED' | 'REJECTED',
  ) {
    if (!token) return

    try {
      setProcessingSettlementId(request.id)
      setPendingSettlementError(null)

      await decideSettlement(
        request.groupId,
        request.id,
        decision,
        token,
      )

      await Promise.all([
        handleLoadPendingSettlements(),
        handleLoadSettlementSuggestions(),
        ...(selectedSettlementGroup === request.groupId
          ? [handleLoadSettlementHistory()]
          : []),
      ])

      if (decision === 'CONFIRMED') {
        const balanceResults = await Promise.all(
          groups.map((group) => getGroupBalances(group.id, token)),
        )

        const userBalances = balanceResults
          .flat()
          .filter((balance) => balance.user.id === user?.id)

        setMyBalances({
          owed: userBalances.reduce(
            (total, balance) => total + Math.max(balance.netBalance, 0),
            0,
          ),
          owe: userBalances.reduce(
            (total, balance) => total + Math.max(-balance.netBalance, 0),
            0,
          ),
        })
      }
    } catch (error) {
      setPendingSettlementError(
        error instanceof Error
          ? error.message
          : 'Failed to process settlement request',
      )
    } finally {
      setProcessingSettlementId(null)
    }
  }
  async function handleRecordSettlement(suggestion: SettlementSuggestion) {
    if (!token || !selectedSettlementGroup) return

    const amountInRupees = Number(settlementAmount)

    if (
      !Number.isFinite(amountInRupees) ||
      amountInRupees <= 0 ||
      !/^\d+(\.\d{1,2})?$/.test(settlementAmount)
    ) {
      setSettlementError('Enter a valid amount with up to 2 decimal places.')
      return
    }

    const amountInPaise = Math.round(amountInRupees * 100)

    if (amountInPaise > suggestion.amount) {
      setSettlementError('Amount cannot exceed the suggested settlement.')
      return
    }

    try {
      setRecordingSettlementId(`${suggestion.from.id}-${suggestion.to.id}`)
      setSettlementError(null)

      await createSettlement(
        selectedSettlementGroup,
        {
          receivedById: suggestion.to.id,
          amount: amountInPaise,
          ...(settlementNote.trim() && { note: settlementNote.trim() }),
        },
        token,
      )
      setSettlementSuccess('Payment request sent successfully. Awaiting receiver confirmation.')
      setSettlementAmount('')
      setSettlementNote('')

      await Promise.all([
        handleLoadSettlementSuggestions(),
        handleLoadSettlementHistory(),
      ])
    } catch (error) {
      setSettlementError(
        error instanceof Error
          ? error.message
          : 'Failed to record settlement',
      )
    } finally {
      setRecordingSettlementId(null)
    }
  }
  function handleEditExpense(expense: Expense) {
    setEditingExpenseId(expense.id)
    setSelectedExpenseGroup(expense.groupId)
    setExpenseDescription(expense.description)
    setExpenseAmount((expense.totalAmount / 100).toFixed(2))
    setExpensePayer(expense.paidById)
    setExpenseSplitType(expense.splitType)

    const splitValues: Record<string, string> = {}

    expense.splits.forEach((split) => {
      splitValues[split.userId] =
        expense.splitType === 'EXACT'
          ? (split.amount / 100).toFixed(2)
          : expense.splitType === 'PERCENTAGE'
            ? ((split.percentageBps ?? 0) / 100).toFixed(2)
            : '0.00'
    })

    setExpenseSplitValues(splitValues)
    setExpenseError(null)
    setExpenseSuccess(null)

    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleCreateExpense() {
    setExpenseError(null)
    setExpenseSuccess(null)
    if (!token) return

    const group = groups.find(
      (item) => item.id === selectedExpenseGroup,
    )

    if (!group) {
      setExpenseError('Please select a group.')
      return
    }

    if (expenseDescription.trim().length < 2) {
      setExpenseError('Description must contain at least 2 characters.')
      return
    }

    const amountInRupees = Number(expenseAmount)

    if (
      !Number.isFinite(amountInRupees) ||
      amountInRupees <= 0 ||
      !/^\d+(\.\d{1,2})?$/.test(expenseAmount)
    ) {
      setExpenseError('Enter a valid amount with up to 2 decimal places.')
      return
    }

    if (!group.members.some((member) => member.userId === expensePayer)) {
      setExpenseError('Please select who paid the expense.')
      return
    }

    const totalAmount = Math.round(amountInRupees * 100)

    let splits: CreateExpensePayload['splits'] = []

    if (expenseSplitType === 'EQUAL') {
      splits = group.members.map((member) => ({
        userId: member.userId,
      }))
    } else {
      splits = group.members.map((member) => {
        const value = Number(expenseSplitValues[member.userId] ?? '0.00')

        return expenseSplitType === 'EXACT'
          ? {
            userId: member.userId,
            amount: Math.round(value * 100),
          }
          : {
            userId: member.userId,
            percentageBps: Math.round(value * 100),
          }
      })

      if (
        group.members.some(
          (member) =>
            !Number.isFinite(
              Number(expenseSplitValues[member.userId] ?? '0.00'),
            ) ||
            Number(expenseSplitValues[member.userId] ?? '0.00') < 0,
        )
      ) {
        setExpenseError('Enter a valid split value for every member.')
        return
      }

      if (
        expenseSplitType === 'EXACT' &&
        splits.reduce((sum, split) => sum + (split.amount ?? 0), 0) !== totalAmount
      ) {
        setExpenseError('Individual amounts must add up to the total expense.')
        return
      }

      if (
        expenseSplitType === 'PERCENTAGE' &&
        splits.reduce(
          (sum, split) => sum + (split.percentageBps ?? 0),
          0,
        ) !== 10000
      ) {
        setExpenseError('Individual percentages must add up to 100%.')
        return
      }
    }

    const payload: CreateExpensePayload = {
      description: expenseDescription.trim(),
      totalAmount,
      paidById: expensePayer,
      splitType: expenseSplitType,
      splits,
    }

    try {
      setIsCreatingExpense(true)
      setExpenseError(null)
      setExpenseSuccess(null)

      if (editingExpenseId) {
        await updateExpense(
          selectedExpenseGroup,
          editingExpenseId,
          payload,
          token,
        )

        setExpenseSuccess('Expense updated successfully!')
      } else {
        const createdExpense = await createExpense(
          selectedExpenseGroup,
          payload,
          token,
        )

        setExpenseSuccess(
          createdExpense.status === 'PENDING_APPROVAL'
            ? 'Expense submitted for approval. Awaiting member responses.'
            : 'Expense created successfully!',
        )
      }

      const expenseResults = await Promise.all(
        groups.map((item) => getGroupExpenses(item.id, token)),
      )

      const allExpenses = expenseResults
        .flat()
        .sort(
          (a, b) =>
            new Date(b.expenseDate).getTime() -
            new Date(a.expenseDate).getTime(),
        )

      setExpenses(allExpenses)

      const balanceResults = await Promise.all(
        groups.map((item) => getGroupBalances(item.id, token)),
      )

      const userBalances = balanceResults
        .flat()
        .filter((balance) => balance.user.id === user?.id)

      setMyBalances({
        owed: userBalances.reduce(
          (total, balance) => total + Math.max(balance.netBalance, 0),
          0,
        ),
        owe: userBalances.reduce(
          (total, balance) => total + Math.max(-balance.netBalance, 0),
          0,
        ),
      })

      setEditingExpenseId(null)
      setExpenseDescription('')
      setExpenseAmount('0.00')
      setExpensePayer('')
    } catch (error) {
      setExpenseError(
        error instanceof Error
          ? error.message
          : 'Failed to create expense.',
      )
    } finally {
      setIsCreatingExpense(false)
    }
  }

  async function handleDecideExpenseApproval(
    expense: Expense,
    decision: 'APPROVED' | 'REJECTED',
  ) {
    if (!token || processingApprovalId) return

    try {
      setApprovalError(null)
      setProcessingApprovalId(expense.id)

      await decideExpenseApproval(
        expense.groupId,
        expense.id,
        decision,
        token,
      )

      // Refresh expenses so the latest approval decisions are visible.
      const expenseResults = await Promise.all(
        groups.map((group) => getGroupExpenses(group.id, token)),
      )

      const allExpenses = expenseResults
        .flat()
        .sort(
          (a, b) =>
            new Date(b.expenseDate).getTime() -
            new Date(a.expenseDate).getTime(),
        )

      setExpenses(allExpenses)

      // Approval may change balances, so refresh the dashboard totals too.
      const balanceResults = await Promise.all(
        groups.map((group) => getGroupBalances(group.id, token)),
      )

      const userBalances = balanceResults
        .flat()
        .filter((balance) => balance.user.id === user?.id)

      setMyBalances({
        owed: userBalances.reduce(
          (total, balance) => total + Math.max(balance.netBalance, 0),
          0,
        ),
        owe: userBalances.reduce(
          (total, balance) => total + Math.max(-balance.netBalance, 0),
          0,
        ),
      })
    } catch (error) {
      setApprovalError(
        error instanceof Error
          ? error.message
          : 'Failed to submit expense decision.',
      )
    } finally {
      setProcessingApprovalId(null)
    }
  }

  async function handleArchiveExpense(expense: Expense) {
    if (!token) return

    const confirmed = window.confirm(
      `Archive "${expense.description}"? It will be removed from the active expense history.`,
    )

    if (!confirmed) return

    try {
      setExpenseError(null)
      setExpenseSuccess(null)

      await archiveExpense(expense.groupId, expense.id, token)

      const expenseResults = await Promise.all(
        groups.map((group) => getGroupExpenses(group.id, token)),
      )

      const allExpenses = expenseResults
        .flat()
        .sort(
          (a, b) =>
            new Date(b.expenseDate).getTime() -
            new Date(a.expenseDate).getTime(),
        )

      setExpenses(allExpenses)

      const balanceResults = await Promise.all(
        groups.map((group) => getGroupBalances(group.id, token)),
      )

      const userBalances = balanceResults
        .flat()
        .filter((balance) => balance.user.id === user?.id)

      setMyBalances({
        owed: userBalances.reduce(
          (total, balance) => total + Math.max(balance.netBalance, 0),
          0,
        ),
        owe: userBalances.reduce(
          (total, balance) => total + Math.max(-balance.netBalance, 0),
          0,
        ),
      })

      setExpenseSuccess('Expense archived successfully!')
    } catch (error) {
      setExpenseError(
        error instanceof Error
          ? error.message
          : 'Failed to archive expense.',
      )
    }
  }
  async function handleCreateGroup() {
    if (!token) return

    const trimmedName = groupName.trim()

    if (!trimmedName) {
      setGroupError('Group name is required.')
      return
    }

    try {
      setIsCreatingGroup(true)
      setGroupError(null)
      setGroupSuccess(null)

      const createdGroup = await createGroup(
        {
          name: trimmedName,
          description: groupDescription.trim() || undefined,
        },
        token,
      )

      const updatedGroups = await getUserGroups(token)
      setGroups(updatedGroups)
      setSelectedGroupId(createdGroup.id)

      setGroupName('')
      setGroupDescription('')
      setGroupSuccess('Group created successfully.')
    } catch (error) {
      setGroupError(
        error instanceof Error
          ? error.message
          : 'Failed to create group.',
      )
    } finally {
      setIsCreatingGroup(false)
    }
  }

  async function handleAddGroupMember() {
    if (!token || !selectedGroupId) return

    const email = newMemberEmail.trim()

    if (!email) {
      setGroupError('Enter the IIT Roorkee email address.')
      return
    }

    try {
      setIsAddingMember(true)
      setGroupError(null)
      setGroupSuccess(null)

      await addGroupMember(
        selectedGroupId,
        { email },
        token,
      )

      const updatedGroup = await getGroupById(
        selectedGroupId,
        token,
      )

      setGroups((currentGroups) =>
        currentGroups.map((group) =>
          group.id === selectedGroupId
            ? { ...group, members: updatedGroup.members }
            : group,
        ),
      )

      setNewMemberEmail('')
      setGroupSuccess('Member added successfully.')
    } catch (error) {
      setGroupError(
        error instanceof Error
          ? error.message
          : 'Failed to add group member.',
      )
    } finally {
      setIsAddingMember(false)
    }
  }
  async function handleLeaveGroup(groupId: string) {
    if (!token || isLeavingGroup) return

    const confirmed = window.confirm(
      'Are you sure you want to leave this group? Your balance must be zero.',
    )

    if (!confirmed) return

    try {
      setIsLeavingGroup(true)
      setGroupError(null)
      setGroupSuccess(null)

      await leaveGroup(groupId, token)

      setGroups((currentGroups) =>
        currentGroups.filter((group) => group.id !== groupId),
      )

      if (selectedGroupId === groupId) {
        setSelectedGroupId('')
      }

      setGroupSuccess('You left the group successfully.')
    } catch (error) {
      setGroupError(
        error instanceof Error
          ? error.message
          : 'Failed to leave group.',
      )
    } finally {
      setIsLeavingGroup(false)
    }
  }
  if (authPage === 'verify') {
    return (
      <VerifyEmail
        onLoginClick={() => {
          window.history.replaceState({}, '', window.location.pathname)
          setAuthPage('login')
        }}
      />
    )
  }

  if (!isAuthenticated) {
    return authPage === 'register' ? (
      <Register
        onLoginClick={() => setAuthPage('login')}
        theme={theme}
        onToggleTheme={() => setTheme(theme === 'light' ? 'dark' : 'light')}
      />
    ) : (
      <Login
        onRegisterClick={() => setAuthPage('register')}
        theme={theme}
        onToggleTheme={() => setTheme(theme === 'light' ? 'dark' : 'light')}
      />
    )
  }
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="flex min-h-screen">
        {/* Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white px-5 py-7 dark:border-slate-800 dark:bg-slate-900 md:flex md:flex-col">          <div className="mb-12">
          <h1 className="text-2xl font-bold tracking-tight text-indigo-700">
            Hostel Split
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            IIT Roorkee Edition
          </p>
        </div>

          <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Workspace
          </p>

          <nav className="space-y-1">
            {navigation.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => setActivePage(item.label)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition ${activePage === item.label
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                  : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
              >
                <span className="text-lg">{item.symbol}</span>
                {item.label}
              </button>
            ))}
          </nav>

          <div className="mt-auto rounded-2xl bg-indigo-50 p-4">
            <p className="text-sm font-semibold text-indigo-900">
              Split expenses fairly.
            </p>
            <p className="mt-1 text-xs leading-5 text-indigo-700">
              Keep track of shared bills and settle up with your friends.
            </p>
          </div>
        </aside>

        {/* Main content */}
        <main className="min-w-0 flex-1">
          {/* Header */}
          {/* Header */}
          <header className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-5 dark:border-slate-800 dark:bg-slate-900 sm:px-8">
            <div>
              <h2 className="text-lg font-semibold">
                {activePage === 'Dashboard'
                  ? `Welcome back, ${user?.name ?? 'User'}`
                  : activePage}
              </h2>
              {activePage === 'Dashboard' && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Your hostel expenses at a glance
                </p>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={isMobileMenuOpen}
                className="rounded-lg border border-slate-200 p-2 text-slate-700 dark:border-slate-700 dark:text-slate-200 md:hidden"
              >
                {isMobileMenuOpen ? 'Close' : 'Menu'}
              </button>

              <button
                type="button"
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {theme === 'light' ? 'Dark mode' : 'Light mode'}
              </button>

              <button
                type="button"
                onClick={logout}
                className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
              >
                Logout
              </button>
            </div>
          </header>

          {isMobileMenuOpen && (
            <nav className="border-b border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900 md:hidden">
              <div className="space-y-2">
                {navigation.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setActivePage(item.label)
                      setIsMobileMenuOpen(false)
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium ${activePage === item.label
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                      : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                  >
                    <span className="text-lg">{item.symbol}</span>
                    {item.label}
                  </button>
                ))}
              </div>
            </nav>
          )}

          {activePage === 'Dashboard' ? (
            <div className="mx-auto max-w-7xl space-y-8 px-5 py-8 sm:px-8">
              {/* Welcome */}
              {/* Dashboard introduction */}
              <section>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Here is what is happening with your groups.
                </p>
              </section>

              {/* Summary cards */}
              <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <SummaryCard
                  title="You are owed"
                  amount={`\u20B9${(myBalances.owed / 100).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`}
                  detail="Across all groups"
                  color="text-emerald-600"
                />
                <SummaryCard
                  title="You owe"
                  amount={`\u20B9${(myBalances.owe / 100).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`}
                  detail="Across all groups"
                  color="text-rose-600"
                />
                <SummaryCard
                  title="Net balance"
                  amount={`${myBalances.owed >= myBalances.owe ? '+' : '-'}\u20B9${(
                    Math.abs(myBalances.owed - myBalances.owe) / 100
                  ).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`}
                  detail={
                    myBalances.owed > myBalances.owe
                      ? 'You are owed overall'
                      : myBalances.owed < myBalances.owe
                        ? 'You owe overall'
                        : 'All settled up'
                  }
                  color="text-indigo-600"
                />
                <SummaryCard
                  title="Active groups"
                  amount={isDashboardLoading ? '...' : String(groups.length)}
                  detail="Your shared spaces"
                  color="text-slate-900 dark:text-slate-100"
                />
              </section>

              {/* Incoming settlement requests */}
              {pendingSettlements.length > 0 && (
                <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/30 sm:p-6">
                  <div className="mb-4">
                    <h3 className="font-semibold text-amber-900 dark:text-amber-200">
                      Pending Payment Requests
                      <span className="ml-2 rounded-full bg-amber-200 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-900 dark:text-amber-100">
                        {pendingSettlements.length}
                      </span>
                    </h3>
                    <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
                      Confirm only after you have actually received the money.
                    </p>
                  </div>

                  {pendingSettlementError && (
                    <p className="mb-3 text-sm text-red-600 dark:text-red-400">
                      {pendingSettlementError}
                    </p>
                  )}

                  <div className="space-y-3">
                    {pendingSettlements.map((request) => {
                      const group = groups.find(
                        (item) => item.id === request.groupId,
                      )

                      return (
                        <div
                          key={request.id}
                          className="flex flex-col justify-between gap-4 rounded-xl border border-amber-200 bg-white p-4 dark:border-amber-900 dark:bg-slate-900 sm:flex-row sm:items-center"
                        >
                          <div>
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {request.paidBy.name} says they paid you
                            </p>
                            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                              Group: {group?.name ?? 'Group'}
                            </p>
                            {request.note && (
                              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                                Note: {request.note}
                              </p>
                            )}
                            <p className="mt-2 text-lg font-semibold text-slate-900 dark:text-slate-100">
                              {'\u20B9'}
                              {(request.amount / 100).toLocaleString('en-IN', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleDecideSettlement(request, 'CONFIRMED')
                              }
                              disabled={processingSettlementId === request.id}
                              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {processingSettlementId === request.id
                                ? 'Processing...'
                                : 'Confirm Received'}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleDecideSettlement(request, 'REJECTED')
                              }
                              disabled={processingSettlementId === request.id}
                              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              )}

              {/* Expenses and groups */}
              <section className="grid gap-6 xl:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6 xl:col-span-2">
                  <div className="mb-6 flex items-center justify-between">
                    <div>
                      <h3 className="font-semibold">Recent expenses</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        Latest activity across your groups
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        shouldScrollToExpenseHistory.current = true
                        setActivePage('Expenses')
                      }}
                      className="text-sm font-medium text-indigo-600 transition-colors hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300"
                    >
                      View all
                    </button>
                  </div>

                  <div className="space-y-5">
                    {isDashboardLoading ? (
                      <p className="py-6 text-center text-sm text-slate-500">
                        Loading expenses...
                      </p>
                    ) : dashboardError ? (
                      <p className="py-6 text-center text-sm text-red-500">
                        {dashboardError}
                      </p>
                    ) : expenses.filter((expense) => expense.status === 'APPROVED').length === 0 ? (
                      <p className="py-6 text-center text-sm text-slate-500">
                        No expenses yet. Add your first expense to get started.
                      </p>
                    ) : (
                      expenses
                        .filter((expense) => expense.status === 'APPROVED')
                        .slice(0, 5)
                        .map((expense) => {
                          const group = groups.find((item) => item.id === expense.groupId)

                          return (
                            <div
                              key={expense.id}
                              className="flex items-center justify-between gap-3"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-xs font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                                  {expense.paidBy.name
                                    .split(' ')
                                    .map((part) => part[0])
                                    .join('')
                                    .slice(0, 2)
                                    .toUpperCase()}
                                </div>

                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold">
                                    {expense.description}
                                  </p>
                                  <p className="mt-1 text-xs text-slate-500">
                                    {group?.name ?? 'Unknown group'}{' · '}
                                    {new Date(expense.expenseDate).toLocaleDateString('en-IN')}
                                    {' · Paid by '}
                                    {expense.paidBy.name}
                                  </p>
                                </div>
                              </div>

                              <p className="shrink-0 text-sm font-semibold">
                                {'\u20B9'}{(expense.totalAmount / 100).toLocaleString('en-IN', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </p>
                            </div>
                          )
                        })
                    )}
                  </div>
                </div>

                {/* Groups */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
                  <h3 className="font-semibold">Your groups</h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Shared expense spaces
                  </p>

                  <div className="mt-6 space-y-5">
                    {isDashboardLoading ? (
                      <p className="text-sm text-slate-500">Loading groups...</p>
                    ) : dashboardError ? (
                      <p className="text-sm text-red-500">{dashboardError}</p>
                    ) : groups.length === 0 ? (
                      <p className="text-sm text-slate-500">You haven't joined any groups yet.</p>
                    ) : (
                      groups.map((group) => (
                        <GroupItem
                          key={group.id}
                          name={group.name}
                          members={`${group.members.length} members`}
                          initials={group.name.charAt(0).toUpperCase()}
                          onClick={() => {
                            setSelectedGroupId(group.id)
                            setGroupError(null)
                            setGroupSuccess(null)
                            setActivePage('My Groups')
                          }}
                        />
                      ))
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActivePage('My Groups')}
                    className="mt-7 w-full rounded-xl border border-dashed border-indigo-300 p-3 text-center text-sm font-medium text-indigo-600 transition-colors hover:bg-indigo-50 dark:hover:bg-indigo-950"
                  >
                    + Create a group
                  </button>
                </div>
              </section>

              {/* Settlement section */}


            </div>
          ) : activePage === 'My Groups' ? (
            <div className="mx-auto max-w-5xl space-y-8 px-5 py-8 sm:px-8">

              {/* Create group */}
              <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="text-lg font-semibold">Create a new group</h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Create a group for your hostel room, mess table, or trip.
                </p>

                <div className="mt-5 space-y-4">
                  <div>
                    <label className="mb-2 block text-sm font-medium">
                      Group name
                    </label>
                    <input
                      type="text"
                      value={groupName}
                      onChange={(event) => setGroupName(event.target.value)}
                      placeholder="e.g. Hostel Room 204"
                      maxLength={100}
                      className="w-full rounded-xl border border-slate-300 bg-transparent px-4 py-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium">
                      Description (optional)
                    </label>
                    <textarea
                      value={groupDescription}
                      onChange={(event) => setGroupDescription(event.target.value)}
                      placeholder="What is this group for?"
                      maxLength={500}
                      rows={2}
                      className="w-full rounded-xl border border-slate-300 bg-transparent px-4 py-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleCreateGroup}
                    disabled={isCreatingGroup}
                    className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isCreatingGroup ? 'Creating...' : 'Create Group'}
                  </button>
                </div>
              </section>

              {/* Feedback */}
              {groupError && (
                <p className="rounded-xl bg-red-50 p-4 text-sm text-red-600 dark:bg-red-950/30 dark:text-red-400">
                  {groupError}
                </p>
              )}

              {groupSuccess && (
                <p className="rounded-xl bg-green-50 p-4 text-sm text-green-700 dark:bg-green-950/30 dark:text-green-400">
                  {groupSuccess}
                </p>
              )}

              {/* Existing groups */}
              <section>
                <div className="mb-5">
                  <h3 className="text-lg font-semibold">Your groups</h3>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Manage your groups and their members.
                  </p>
                </div>

                {groups.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                    <p className="font-medium">No groups yet</p>
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                      Create your first group using the form above.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-5 md:grid-cols-2">
                    {groups.map((group) => (
                      <article
                        key={group.id}
                        className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h4 className="font-semibold">{group.name}</h4>
                            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                              {group.description || 'No description'}
                            </p>
                          </div>
                          <span className="rounded-lg bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                            {group.members.length} members
                          </span>
                        </div>

                        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                          {group._count.expenses} expenses
                        </p>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedGroupId(
                              selectedGroupId === group.id ? '' : group.id,
                            )
                            setGroupError(null)
                            setGroupSuccess(null)
                          }}
                          className="mt-5 rounded-xl border border-indigo-500 px-4 py-2 text-sm font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950"
                        >
                          {selectedGroupId === group.id
                            ? 'Close management'
                            : 'Manage members'}
                        </button>

                        {selectedGroupId === group.id && (
                          <div className="mt-5 border-t border-slate-200 pt-5 dark:border-slate-700">
                            <h5 className="mb-3 text-sm font-semibold">
                              Group members
                            </h5>

                            <div className="space-y-3">
                              {group.members.map((member) => (
                                <div
                                  key={member.userId}
                                  className="flex items-center justify-between gap-3 text-sm"
                                >
                                  <div>
                                    <p className="font-medium">
                                      {member.user.name}
                                      {member.userId === user?.id ? ' (You)' : ''}
                                    </p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                      {member.user.email}
                                    </p>
                                  </div>
                                  <span className="text-xs text-slate-500">
                                    {member.role}
                                  </span>
                                </div>
                              ))}
                            </div>
                            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700">
                              <button
                                type="button"
                                onClick={() => handleLeaveGroup(group.id)}
                                disabled={isLeavingGroup}
                                className="rounded-xl border border-red-500 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-950"
                              >
                                {isLeavingGroup ? 'Leaving...' : 'Leave Group'}
                              </button>
                            </div>
                            {group.members.some(
                              (member) =>
                                member.userId === user?.id &&
                                member.role === 'ADMIN',
                            ) && (
                                <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-700">
                                  <h5 className="mb-3 text-sm font-semibold">
                                    Add a member
                                  </h5>

                                  <input
                                    type="email"
                                    value={newMemberEmail}
                                    onChange={(event) =>
                                      setNewMemberEmail(event.target.value)
                                    }
                                    placeholder="student@ee.iitr.ac.in"
                                    className="w-full rounded-xl border border-slate-300 bg-transparent px-4 py-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700"
                                  />

                                  <button
                                    type="button"
                                    onClick={handleAddGroupMember}
                                    disabled={isAddingMember}
                                    className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    {isAddingMember ? 'Adding...' : 'Add Member'}
                                  </button>
                                </div>
                              )}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : activePage === 'Expenses' ? (
            <div className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-8">
              <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-6">
                  <h3 className="text-lg font-semibold">
                    {editingExpenseId ? 'Edit Expense' : 'Add a group expense'}
                  </h3>                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Record a bill paid by one member and split it among your group.
                  </p>
                </div>

                <div className="space-y-5">
                  <div>
                    <label className="mb-2 block text-sm font-medium">Group</label>

                    <div className="relative">
                      <select
                        value={selectedExpenseGroup}
                        onChange={(event) => {
                          setSelectedExpenseGroup(event.target.value)
                          setExpensePayer('')
                          setExpenseSplitValues({})
                          setExpenseError(null)
                          setExpenseSuccess(null)
                        }}
                        className="w-full appearance-none rounded-xl border border-slate-300 bg-transparent px-3 py-3 pr-10 text-sm dark:border-slate-700"
                      >
                        <option value="" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                          Select group
                        </option>

                        {groups.map((group) => (
                          <option
                            key={group.id}
                            value={group.id}
                            className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white"
                          >
                            {group.name}
                          </option>
                        ))}
                      </select>

                      <svg
                        className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="m6 9 6 6 6-6"
                        />
                      </svg>
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium">Description</label>
                    <input
                      type="text"
                      value={expenseDescription}
                      onChange={(event) => {
                        setExpenseDescription(event.target.value)
                        setExpenseSuccess(null)
                        setExpenseError(null)
                      }}
                      maxLength={200}
                      placeholder="e.g. Dinner, groceries, electricity bill"
                      className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-3 text-sm dark:border-slate-700"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium">Total amount (₹)</label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={expenseAmount}
                      onChange={(event) => {
                        setExpenseAmount(event.target.value)
                        setExpenseSuccess(null)
                        setExpenseError(null)
                      }}
                      placeholder="1200.00"
                      className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-3 text-sm dark:border-slate-700"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium">Paid by</label>

                    <div className="relative">
                      <select
                        value={expensePayer}
                        onChange={(event) => setExpensePayer(event.target.value)}
                        disabled={!selectedExpenseGroup}
                        className="w-full appearance-none rounded-xl border border-slate-300 bg-transparent px-3 py-3 pr-10 text-sm dark:border-slate-700"
                      >
                        <option value="" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                          Select who paid the bill
                        </option>

                        {groups
                          .find((group) => group.id === selectedExpenseGroup)
                          ?.members.map((member) => (
                            <option
                              key={member.userId}
                              value={member.userId}
                              className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white"
                            >
                              {member.user.name}
                            </option>
                          ))}
                      </select>

                      <svg
                        className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="m6 9 6 6 6-6"
                        />
                      </svg>
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium">Split type</label>

                    <div className="relative">
                      <select
                        value={expenseSplitType}
                        onChange={(event) => {
                          setExpenseSplitType(
                            event.target.value as 'EQUAL' | 'EXACT' | 'PERCENTAGE',
                          )
                          setExpenseSplitValues({})
                          setExpenseSuccess(null)
                          setExpenseError(null)
                        }}
                        className="w-full appearance-none rounded-xl border border-slate-300 bg-transparent px-3 py-3 pr-10 text-sm dark:border-slate-700"
                      >
                        <option value="EQUAL" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                          Split equally
                        </option>
                        <option value="EXACT" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                          Exact amounts
                        </option>
                        <option value="PERCENTAGE" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                          Percentage
                        </option>
                      </select>

                      <svg
                        className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="m6 9 6 6 6-6"
                        />
                      </svg>
                    </div>
                  </div>

                  {selectedExpenseGroup && (
                    <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
                      <p className="mb-3 text-sm font-semibold">
                        Split participants
                      </p>
                      <div className="space-y-3">
                        {groups
                          .find((group) => group.id === selectedExpenseGroup)
                          ?.members.map((member) => (
                            <div
                              key={member.userId}
                              className="flex items-center justify-between gap-3 text-sm"
                            >
                              <span>{member.user.name}</span>

                              {expenseSplitType === 'EQUAL' ? (
                                <span className="text-slate-500">
                                  Included equally
                                </span>
                              ) : (
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={expenseSplitValues[member.userId] ?? '0.00'}
                                  onChange={(event) => {
                                    setExpenseSplitValues((previous) => ({
                                      ...previous,
                                      [member.userId]: event.target.value,
                                    }))
                                    setExpenseSuccess(null)
                                    setExpenseError(null)
                                  }}
                                  placeholder={
                                    expenseSplitType === 'EXACT'
                                      ? 'Amount (₹)'
                                      : 'Percentage (%)'
                                  }
                                  className="w-36 rounded-lg border border-slate-300 bg-white px-3 py-2 text-right text-sm text-slate-900 dark:border-slate-600"
                                />
                              )}
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  {expenseSplitType === 'EQUAL' && selectedExpenseGroup && expenseAmount && Number(expenseAmount) > 0 && (
                    <p className="text-sm text-indigo-600 dark:text-indigo-400">
                      Approx. ₹{(Number(expenseAmount) / (
                        groups.find((group) => group.id === selectedExpenseGroup)?.members.length || 1
                      )).toFixed(2)} per member.
                    </p>
                  )}

                  {expenseError && (
                    <p className="text-sm text-red-500">{expenseError}</p>
                  )}

                  {expenseSuccess && (
                    <p className="text-sm text-green-600">{expenseSuccess}</p>
                  )}

                  <button
                    type="button"
                    onClick={handleCreateExpense}
                    disabled={isCreatingExpense || !selectedExpenseGroup}
                    className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {isCreatingExpense
                      ? editingExpenseId
                        ? 'Saving changes...'
                        : 'Adding expense...'
                      : editingExpenseId
                        ? 'Save Changes'
                        : 'Add Expense'}
                  </button>
                  {editingExpenseId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingExpenseId(null)
                        setExpenseDescription('')
                        setExpenseAmount('0.00')
                        setExpensePayer('')
                        setExpenseSplitValues({})
                        setExpenseError(null)
                        setExpenseSuccess(null)
                      }}
                      className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Cancel Editing
                    </button>
                  )}
                </div>
              </section>

              {/* Expense History */}
              <section
                ref={expenseHistoryRef}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8"
              >
                <div className="mb-6">
                  <h3 className="text-lg font-semibold">Expense History</h3>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    View and manage expenses across your groups.
                  </p>
                </div>

                {expenses.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center dark:border-slate-700">
                    <p className="font-medium text-slate-600 dark:text-slate-300">
                      No expenses recorded yet.
                    </p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Add your first group expense above.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {expenses.map((expense) => {
                      const group = groups.find(
                        (item) => item.id === expense.groupId,
                      )

                      const canManageExpense =
                        expense.createdById === user?.id ||
                        group?.members.some(
                          (member) =>
                            member.userId === user?.id &&
                            member.role === 'ADMIN',
                        )

                      const approvedCount = expense.approvals.filter(
                        (approval) => approval.status === 'APPROVED',
                      ).length

                      const totalApprovals = expense.approvals.length

                      const currentUserApproval = expense.approvals.find(
                        (approval) => approval.userId === user?.id,
                      )

                      const canApproveExpense =
                        expense.status === 'PENDING_APPROVAL' &&
                        currentUserApproval?.status === 'PENDING'

                      const isProcessingApproval =
                        processingApprovalId === expense.id

                      return (
                        <div
                          key={expense.id}
                          className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"
                        >
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                              <h4 className="font-semibold text-slate-900 dark:text-white">
                                {expense.description}
                              </h4>

                              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                                {group?.name ?? 'Unknown group'}
                              </p>

                              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                                Paid by {expense.paidBy.name}
                              </p>
                              <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-800 dark:bg-amber-950">
                                <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                                  YOUR SHARE IN THIS EXPENSE
                                </p>
                                <p className="mt-1 text-2xl font-extrabold text-amber-900 dark:text-amber-100">
                                  ₹{(
                                    (expense.splits.find(
                                      (split) => split.userId === user?.id,
                                    )?.amount ?? 0) / 100
                                  ).toFixed(2)}
                                </p>
                              </div>
                              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                {expense.splitType} split
                                {' · '}
                                {new Date(
                                  expense.expenseDate,
                                ).toLocaleDateString()}
                              </p>
                              <div className="mt-3 space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${expense.status === 'APPROVED'
                                      ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300'
                                      : expense.status === 'REJECTED'
                                        ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                                        : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                                      }`}
                                  >
                                    {expense.status === 'PENDING_APPROVAL'
                                      ? 'Pending Approval'
                                      : expense.status === 'APPROVED'
                                        ? 'Approved'
                                        : 'Rejected'}
                                  </span>

                                  <span className="text-xs text-slate-500 dark:text-slate-400">
                                    {approvedCount}/{totalApprovals} approvals
                                  </span>
                                </div>

                                {expense.status === 'PENDING_APPROVAL' && (
                                  <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                    <div
                                      className="h-full rounded-full bg-indigo-600 transition-all"
                                      style={{
                                        width: `${totalApprovals > 0
                                          ? (approvedCount / totalApprovals) * 100
                                          : 0
                                          }%`,
                                      }}
                                    />
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col gap-3 sm:items-end">
                              <p className="text-lg font-bold text-slate-900 dark:text-white">
                                ₹{(expense.totalAmount / 100).toFixed(2)}
                              </p>
                              {approvalError && (
                                <p className="text-sm text-red-500">
                                  {approvalError}
                                </p>
                              )}

                              {canApproveExpense && (
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDecideExpenseApproval(
                                        expense,
                                        'APPROVED',
                                      )
                                    }
                                    disabled={isProcessingApproval}
                                    className="rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-green-700 disabled:opacity-50"
                                  >
                                    {isProcessingApproval
                                      ? 'Submitting...'
                                      : 'Approve'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDecideExpenseApproval(
                                        expense,
                                        'REJECTED',
                                      )
                                    }
                                    disabled={isProcessingApproval}
                                    className="rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-50"
                                  >
                                    Reject
                                  </button>
                                </div>
                              )}
                              {canManageExpense &&
                                expense.status !== 'PENDING_APPROVAL' && (
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleEditExpense(expense)
                                      }
                                      className="rounded-lg border border-indigo-200 px-3 py-2 text-sm font-medium text-indigo-600 transition hover:bg-indigo-50 dark:border-indigo-900 dark:text-indigo-400 dark:hover:bg-indigo-950"
                                    >
                                      Edit
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleArchiveExpense(expense)
                                      }
                                      className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
                                    >
                                      Archive
                                    </button>
                                  </div>
                                )}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            </div>

          ) : activePage === 'Settle Up' ? (
            <div className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-8">
              <section className="rounded-2xl bg-indigo-700 p-6 text-white sm:p-8">
                <div>
                  <p className="text-sm font-medium text-indigo-200">Settle up</p>
                  <h3 className="mt-2 text-xl font-bold">
                    Simplify your pending payments
                  </h3>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-indigo-100">
                    Select a group to find out who needs to pay whom.
                  </p>
                </div>

                <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                  <div className="relative min-w-0 flex-1">
                    <select
                      value={selectedSettlementGroup}
                      onChange={(event) => {
                        const groupId = event.target.value

                        setSelectedSettlementGroup(groupId)
                        setSettlementSuggestions([])
                        setSettlementHistory([])
                        setSettlementHistoryError(null)
                        setSettlementError(null)
                        setPendingSettlementError(null)

                        if (groupId && token) {
                          handleLoadSettlementHistory(groupId)
                        }
                      }}
                      className="w-full appearance-none rounded-xl border border-white/20 bg-indigo-800 px-4 py-3 pr-12 text-sm text-white outline-none focus:ring-2 focus:ring-white"
                    >
                      <option value="">Select a group</option>
                      {groups.map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.name}
                        </option>
                      ))}
                    </select>

                    <svg
                      className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="m6 9 6 6 6-6"
                      />
                    </svg>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      handleLoadSettlementSuggestions()
                      handleLoadPendingSettlements()
                      handleLoadSettlementHistory()
                    }}
                    disabled={!selectedSettlementGroup || isSettlementLoading}
                    className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSettlementLoading ? 'Loading...' : 'View suggestions'}
                  </button>
                </div>

                {settlementError && (
                  <p className="mt-4 text-sm text-red-200">
                    {settlementError}
                  </p>
                )}

                {settlementSuccess && (
                  <p className="mt-4 text-sm font-medium text-green-200">
                    {settlementSuccess}
                  </p>
                )}

                {settlementSuggestions.length > 0 && (
                  <div className="mt-6 space-y-3">
                    <h4 className="text-sm font-semibold text-indigo-100">
                      Suggested payments
                    </h4>

                    {settlementSuggestions.map((suggestion, index) => (
                      <div
                        key={`${suggestion.from.id}-${suggestion.to.id}-${index}`}
                        className="flex flex-col justify-between gap-2 rounded-xl bg-white/10 p-4 sm:flex-row sm:items-center"
                      >
                        <p className="text-sm">
                          <span className="font-semibold">{suggestion.from.name}</span>
                          <span className="mx-2 text-indigo-200">pays</span>
                          <span className="font-semibold">{suggestion.to.name}</span>
                        </p>

                        <p className="text-lg font-bold">
                          {'\u20B9'}
                          {(suggestion.amount / 100).toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </p>
                        {suggestion.from.id === user?.id && (
                          <button
                            type="button"
                            onClick={() => {
                              const id = `${suggestion.from.id}-${suggestion.to.id}`
                              setActiveSettlementId(activeSettlementId === id ? null : id)
                              setSettlementAmount((suggestion.amount / 100).toFixed(2))
                              setSettlementNote('')
                              setSettlementError(null)
                            }}
                            className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-600"
                          >
                            Record Settlement
                          </button>
                        )}
                        {suggestion.from.id === user?.id &&
                          activeSettlementId === `${suggestion.from.id}-${suggestion.to.id}` && (
                            <div className="mt-3 w-full space-y-3 rounded-xl bg-white/10 p-4">
                              <div>
                                <label className="mb-1 block text-sm text-indigo-100">
                                  Amount (₹)
                                </label>
                                <input
                                  type="number"
                                  min="0.01"
                                  max={(suggestion.amount / 100).toFixed(2)}
                                  step="0.01"
                                  value={settlementAmount}
                                  onChange={(event) => setSettlementAmount(event.target.value)}
                                  placeholder="Enter amount"
                                  className="w-full rounded-lg border border-white/20 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-indigo-300"
                                />
                              </div>

                              <div>
                                <label className="mb-1 block text-sm text-indigo-100">
                                  Note (optional)
                                </label>
                                <input
                                  type="text"
                                  value={settlementNote}
                                  onChange={(event) => setSettlementNote(event.target.value)}
                                  maxLength={200}
                                  placeholder="e.g. Paid through UPI"
                                  className="w-full rounded-lg border border-white/20 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-indigo-300"
                                />
                              </div>

                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => setActiveSettlementId(null)}
                                  className="rounded-lg border border-white/30 px-4 py-2 text-sm text-white"
                                >
                                  Cancel
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleRecordSettlement(suggestion)}
                                  disabled={
                                    recordingSettlementId ===
                                    `${suggestion.from.id}-${suggestion.to.id}`
                                  }
                                  className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-indigo-700 disabled:opacity-50"
                                >
                                  {recordingSettlementId ===
                                    `${suggestion.from.id}-${suggestion.to.id}`
                                    ? 'Recording...'
                                    : 'Confirm Payment'}
                                </button>
                              </div>
                            </div>
                          )}
                      </div>
                    ))}
                  </div>
                )}

                {!isSettlementLoading &&
                  !settlementError &&
                  selectedSettlementGroup &&
                  settlementSuggestions.length === 0 && (
                    <p className="mt-4 text-sm text-indigo-100">
                      No pending settlements in this group.
                    </p>
                  )}
                {/* Settlement History */}
                {selectedSettlementGroup && (
                  <div className="mt-8 border-t border-white/20 pt-6">
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="text-lg font-semibold text-white">
                        Settlement History
                      </h3>

                      <button
                        type="button"
                        onClick={() => handleLoadSettlementHistory()}
                        disabled={isSettlementHistoryLoading}
                        className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white transition hover:bg-white/20 disabled:opacity-50"
                      >
                        {isSettlementHistoryLoading ? 'Loading...' : 'Refresh'}
                      </button>
                    </div>

                    {settlementHistoryError && (
                      <p className="mb-3 text-sm text-red-200">
                        {settlementHistoryError}
                      </p>
                    )}

                    {isSettlementHistoryLoading &&
                      settlementHistory.length === 0 && (
                        <p className="text-sm text-indigo-100">
                          Loading settlement history...
                        </p>
                      )}

                    {!isSettlementHistoryLoading &&
                      !settlementHistoryError &&
                      settlementHistory.length === 0 && (
                        <p className="text-sm text-indigo-100">
                          No settlement records found for this group.
                        </p>
                      )}

                    <div className="space-y-3">
                      {settlementHistory.map((settlement) => (
                        <div
                          key={settlement.id}
                          className="rounded-xl border border-white/10 bg-white/10 p-4"
                        >
                          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                            <div>
                              <p className="text-sm font-medium text-white">
                                {settlement.paidBy.name}
                                <span className="mx-2 text-indigo-200">→</span>
                                {settlement.receivedBy.name}
                              </p>

                              <p className="mt-1 text-xs text-indigo-200">
                                Requested on{' '}
                                {new Date(settlement.createdAt).toLocaleString()}
                              </p>

                              {settlement.settledAt && (
                                <p className="mt-1 text-xs text-indigo-200">
                                  Confirmed on{' '}
                                  {new Date(settlement.settledAt).toLocaleString()}
                                </p>
                              )}

                              {settlement.note && (
                                <p className="mt-2 text-sm text-indigo-100">
                                  Note: {settlement.note}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                              <p className="text-base font-semibold text-white">
                                ₹{(settlement.amount / 100).toFixed(2)}
                              </p>

                              <span
                                className={`rounded-full px-3 py-1 text-xs font-semibold ${settlement.status === 'CONFIRMED'
                                  ? 'bg-green-500/20 text-green-200'
                                  : settlement.status === 'REJECTED'
                                    ? 'bg-red-500/20 text-red-200'
                                    : 'bg-amber-500/20 text-amber-200'
                                  }`}
                              >
                                {settlement.status}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>
          ) : (
            <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                This section is under development.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

function SummaryCard({
  title,
  amount,
  detail,
  color,
}: {
  title: string
  amount: string
  detail: string
  color: string
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">      <p className="text-sm text-slate-500 dark:text-slate-400">{title}</p>
      <p className={`mt-3 text-2xl font-bold tracking-tight ${color}`}>
        {amount}
      </p>
      <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">{detail}</p>
    </div>
  )
}

function GroupItem({
  name,
  members,
  initials,
  onClick,
}: {
  name: string
  members: string
  initials: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 font-semibold text-slate-600">
        {initials}
      </div>
      <div>
        <p className="text-sm font-semibold">{name}</p>
        <p className="mt-1 text-xs text-slate-500">{members}</p>
      </div>
    </button>
  )
}

export default App

