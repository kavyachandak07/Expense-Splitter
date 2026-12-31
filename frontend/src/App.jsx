import { useState, useEffect } from 'react';

import {
    LayoutDashboard,
    Users,
    Receipt,
    ArrowLeftRight,
    Wallet,
    Bell,
    Plus,
    ArrowUpRight,
    ArrowDownLeft,
    Menu,
    X,
    IndianRupee,
    CreditCard,
    UserRound,
    ChevronDown
} from 'lucide-react';

import {
    getGroups,
    getExpenses,
    getGroupBalances,
    getUsers,
    createExpense,
    createGroup,
    getSettlementPlan,
    getSettlements,
    createSettlement
} from './api';

import './App.css';

function App() {
    const [activePage, setActivePage] = useState('Dashboard');
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [notificationsOpen, setNotificationsOpen] = useState(false);

    const [groups, setGroups] = useState([]);
    const [users, setUsers] = useState([]);
    const [showGroupForm, setShowGroupForm] = useState(false);
    const [groupName, setGroupName] = useState('');
    const [selectedMembers, setSelectedMembers] = useState([]);
    const [groupError, setGroupError] = useState('');
    const [creatingGroup, setCreatingGroup] = useState(false);
    const [expenses, setExpenses] = useState([]);
    const [notificationSettlements, setNotificationSettlements] = useState([]);
    const [dashboardBalanceTotals, setDashboardBalanceTotals] = useState({ net: 0, owe: 0, owed: 0 });
    const [dashboardBalancesLoading, setDashboardBalancesLoading] = useState(true);

    // Balances page state
    const [balanceGroupId, setBalanceGroupId] = useState('');
    const [balances, setBalances] = useState([]);
    const [balancesLoading, setBalancesLoading] = useState(false);
    const [balancesError, setBalancesError] = useState('');

    // Settlements page state
    const [settlementGroupId, setSettlementGroupId] = useState('');
    const [settlementPlan, setSettlementPlan] = useState([]);
    const [settlementHistory, setSettlementHistory] = useState([]);
    const [settlementMembers, setSettlementMembers] = useState([]);
    const [settlementLoading, setSettlementLoading] = useState(false);
    const [settlementError, setSettlementError] = useState('');
    const [settlementRefresh, setSettlementRefresh] = useState(0);
    const [showSettlementForm, setShowSettlementForm] = useState(false);
    const [settlementPaidBy, setSettlementPaidBy] = useState('');
    const [settlementPaidTo, setSettlementPaidTo] = useState('');
    const [settlementAmount, setSettlementAmount] = useState('');
    const [savingSettlement, setSavingSettlement] = useState(false);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const [showExpenseForm, setShowExpenseForm] = useState(false);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    const [members, setMembers] = useState([]);
    const [membersLoading, setMembersLoading] = useState(false);

    const [groupId, setGroupId] = useState('');
    const [paidBy, setPaidBy] = useState('');
    const [description, setDescription] = useState('');
    const [amount, setAmount] = useState('');
    const [splitType, setSplitType] = useState('equal');
    const [splitValues, setSplitValues] = useState({});

    async function loadDashboard() {
        try {
            setError('');

            const [groupData, expenseData, userData] = await Promise.all([
                getGroups(),
                getExpenses(),
                getUsers()
            ]);

            setGroups(groupData);
            setExpenses(expenseData);
            setUsers(userData);

            // The current demo profile is user_id 1 (Anishka).
            setDashboardBalancesLoading(true);
            const balanceResults = await Promise.allSettled(
                groupData.map((group) => getGroupBalances(group.group_id))
            );

            let net = 0;
            let owe = 0;
            let owed = 0;

            balanceResults.forEach((result) => {
                if (result.status !== 'fulfilled' || !Array.isArray(result.value)) return;
                const currentUser = result.value.find((member) => Number(member.user_id) === 1);
                if (!currentUser) return;

                const balance = Number(currentUser.balance) || 0;
                net += balance;
                if (balance < 0) owe += Math.abs(balance);
                if (balance > 0) owed += balance;
            });

            setDashboardBalanceTotals({
                net: Number(net.toFixed(2)),
                owe: Number(owe.toFixed(2)),
                owed: Number(owed.toFixed(2))
            });
            setDashboardBalancesLoading(false);

        } catch (err) {
            setError(err.message);
            setDashboardBalancesLoading(false);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadDashboard();
    }, []);

    useEffect(() => {
    if (!notificationsOpen) return;

    async function refreshNotifications() {
    try {
        const [expenseData, settlementData] = await Promise.all([
            getExpenses(),
            Promise.all(
                groups.map((group) => getSettlements(group.group_id))
            )
        ]);

        setExpenses(Array.isArray(expenseData) ? expenseData : []);

        setNotificationSettlements(
            settlementData.flat()
        );
    } catch (err) {
        console.error('Could not refresh notifications:', err);
    }
}

    refreshNotifications();
}, [notificationsOpen]);

    useEffect(() => {
        async function loadMembers() {
            if (!groupId) {
                setMembers([]);
                return;
            }

            try {
                setMembersLoading(true);
                setFormError('');

                const data = await getGroupBalances(groupId);

                setMembers(data);

                if (data.length > 0) {
                    setPaidBy(String(data[0].user_id));

                    const initialValues = {};

                    data.forEach((member) => {
                        initialValues[member.user_id] = '';
                    });

                    setSplitValues(initialValues);
                } else {
                    setPaidBy('');
                    setSplitValues({});
                }

            } catch (err) {
                setMembers([]);
                setFormError(
                    'Could not load group members: ' + err.message
                );
            } finally {
                setMembersLoading(false);
            }
        }

        loadMembers();
    }, [groupId]);

    // Load balances whenever the Balances page or selected group changes
    useEffect(() => {
        if (activePage !== 'Balances') return;

        if (!balanceGroupId) {
            if (groups.length > 0) {
                setBalanceGroupId(String(groups[0].group_id));
            }
            setBalances([]);
            return;
        }

        let cancelled = false;

        async function loadBalances() {
            try {
                setBalancesLoading(true);
                setBalancesError('');
                const data = await getGroupBalances(balanceGroupId);

                if (!cancelled) {
                    setBalances(Array.isArray(data) ? data : []);
                }
            } catch (err) {
                if (!cancelled) {
                    setBalances([]);
                    setBalancesError(err.message || 'Could not load balances.');
                }
            } finally {
                if (!cancelled) setBalancesLoading(false);
            }
        }

        loadBalances();

        return () => {
            cancelled = true;
        };
    }, [activePage, balanceGroupId, groups]);

    const formatCurrency = (value) =>
        `₹${Number(value || 0).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        })}`;

    // Load suggested payments, group members, and payment history
    useEffect(() => {
        if (activePage !== 'Settlements') return;

        if (!settlementGroupId) {
            if (groups.length > 0) {
                setSettlementGroupId(String(groups[0].group_id));
            }
            setSettlementPlan([]);
            setSettlementHistory([]);
            setSettlementMembers([]);
            return;
        }

        let cancelled = false;

        async function loadSettlementData() {
            try {
                setSettlementLoading(true);
                setSettlementError('');

                const [planData, historyData, memberData] = await Promise.all([
                    getSettlementPlan(settlementGroupId),
                    getSettlements(settlementGroupId),
                    getGroupBalances(settlementGroupId)
                ]);

                if (!cancelled) {
                    setSettlementPlan(Array.isArray(planData?.plan) ? planData.plan : []);
                    setSettlementHistory(Array.isArray(historyData) ? historyData : []);
                    setSettlementMembers(Array.isArray(memberData) ? memberData : []);
                }
            } catch (err) {
                if (!cancelled) {
                    setSettlementError(err.message || 'Could not load settlements.');
                    setSettlementPlan([]);
                    setSettlementHistory([]);
                    setSettlementMembers([]);
                }
            } finally {
                if (!cancelled) setSettlementLoading(false);
            }
        }

        loadSettlementData();

        return () => {
            cancelled = true;
        };
    }, [activePage, settlementGroupId, settlementRefresh, groups]);

    const navigation = [
        { name: 'Dashboard', icon: LayoutDashboard },
        { name: 'Groups', icon: Users },
        { name: 'Expenses', icon: Receipt },
        { name: 'Balances', icon: Wallet },
        { name: 'Settlements', icon: ArrowLeftRight },
        { name: 'Profile', icon: UserRound }
    ];

    const pageDescriptions = {
        Dashboard: 'Here is an overview of your shared expenses.',
        Groups: 'Manage your expense-sharing groups.',
        Expenses: 'Keep track of expenses shared with others.',
        Balances: 'See who owes money and who should receive it.',
        Settlements: 'Track payments between group members.',
        Profile: 'View your account information.'
    };

    function handleNavigation(page) {
        setActivePage(page);
        setSidebarOpen(false);
    }

    function openExpenseForm() {
        setFormError('');
        setDescription('');
        setAmount('');
        setSplitType('equal');
        setSplitValues({});
        setGroupId(groups.length ? String(groups[0].group_id) : '');
        setShowExpenseForm(true);
    }

    function closeExpenseForm() {
        if (saving) return;

        setShowExpenseForm(false);
        setFormError('');
    }

    function updateSplitValue(userId, value) {
        setSplitValues((previous) => ({
            ...previous,
            [userId]: value
        }));
    }

    async function handleCreateExpense(event) {
        event.preventDefault();
        setFormError('');

        if (!groupId || !paidBy || !description.trim() || !amount) {
            setFormError('Please fill in all the required fields.');
            return;
        }

        if (Number(amount) <= 0 || !Number.isFinite(Number(amount))) {
            setFormError('Please enter a valid positive amount.');
            return;
        }

        if (members.length === 0) {
            setFormError('This group has no members.');
            return;
        }

        let splits = members.map((member) => ({
            user_id: Number(member.user_id)
        }));

        if (splitType === 'exact' || splitType === 'percentage') {
            splits = members.map((member) => ({
                user_id: Number(member.user_id),
                value: Number(splitValues[member.user_id])
            }));

            if (
                splits.some((split) =>
                    !Number.isFinite(split.value) || split.value < 0
                )
            ) {
                setFormError('Enter a valid non-negative value for every member.');
                return;
            }

            const total = splits.reduce(
                (sum, split) => sum + split.value,
                0
            );

            if (splitType === 'exact' &&
                Math.round(total * 100) !== Math.round(Number(amount) * 100)) {
                setFormError('Exact shares must add up to the total expense.');
                return;
            }

            if (splitType === 'percentage' &&
                Math.abs(total - 100) > 0.000001) {
                setFormError('Percentages must add up to 100%.');
                return;
            }
        }

        const expenseData = {
            group_id: Number(groupId),
            paid_by: Number(paidBy),
            description: description.trim(),
            amount: Number(amount),
            split_type: splitType,
            splits
        };

        try {
            setSaving(true);

            await createExpense(expenseData);

            await loadDashboard();

            setShowExpenseForm(false);
            setDescription('');
            setAmount('');

            alert('Expense added successfully!');

        } catch (err) {
            setFormError(err.message);
        } finally {
            setSaving(false);
        }
    }

    function openGroupForm() {
        setGroupName('');
        setSelectedMembers([]);
        setGroupError('');
        setShowGroupForm(true);
    }

    function closeGroupForm() {
        if (creatingGroup) return;
        setShowGroupForm(false);
        setGroupError('');
    }

    function toggleGroupMember(userId) {
        setSelectedMembers((previous) =>
            previous.includes(Number(userId))
                ? previous.filter((id) => id !== Number(userId))
                : [...previous, Number(userId)]
        );
    }

    async function handleCreateGroup(event) {
        event.preventDefault();
        setGroupError('');

        if (!groupName.trim()) {
            setGroupError('Please enter a group name.');
            return;
        }

        try {
            setCreatingGroup(true);

            await createGroup({
                group_name: groupName.trim(),
                created_by: 1,
                member_ids: selectedMembers
            });

            await loadDashboard();

            setShowGroupForm(false);
            setGroupName('');
            setSelectedMembers([]);
            alert('Group created successfully!');
        } catch (err) {
            setGroupError(err.message);
        } finally {
            setCreatingGroup(false);
        }
    }

    function openSettlementForm(payment = null) {
        setSettlementError('');
        setSettlementPaidBy(payment ? String(payment.paid_by) : '');
        setSettlementPaidTo(payment ? String(payment.paid_to) : '');
        setSettlementAmount(payment ? String(payment.amount) : '');
        setShowSettlementForm(true);
    }

    async function handleCreateSettlement(event) {
        event.preventDefault();
        setSettlementError('');

        const amountValue = Number(settlementAmount);

        if (
            !settlementGroupId ||
            !settlementPaidBy ||
            !settlementPaidTo ||
            !Number.isFinite(amountValue) ||
            amountValue <= 0
        ) {
            setSettlementError('Please enter valid payment details.');
            return;
        }

        if (settlementPaidBy === settlementPaidTo) {
            setSettlementError('The sender and receiver must be different members.');
            return;
        }

        try {
            setSavingSettlement(true);

            await createSettlement({
                group_id: Number(settlementGroupId),
                paid_by: Number(settlementPaidBy),
                paid_to: Number(settlementPaidTo),
                amount: amountValue
            });

            setShowSettlementForm(false);
            setSettlementPaidBy('');
            setSettlementPaidTo('');
            setSettlementAmount('');
            setSettlementRefresh((value) => value + 1);
            alert('Payment recorded successfully!');
        } catch (err) {
            setSettlementError(err.message || 'Could not record this payment.');
        } finally {
            setSavingSettlement(false);
        }
    }

    function renderExpenses() {
        if (loading) {
            return <div className="empty-state">Loading expenses...</div>;
        }

        if (error) {
            return <div className="empty-state error-text">{error}</div>;
        }

        if (expenses.length === 0) {
            return (
                <div className="empty-state">
                    <div className="empty-icon">
                        <Receipt size={25} />
                    </div>
                    <h4>No expenses yet</h4>
                    <p>Your expenses will appear here.</p>
                </div>
            );
        }

        return (
            <div className="data-list">
                {expenses.slice(0, 5).map((expense) => (
                    <div className="data-row" key={expense.expense_id}>
                        <div className="data-row-icon">
                            <Receipt size={18} />
                        </div>

                        <div className="data-row-info">
                            <strong>{expense.description}</strong>
                            <span>
                                {expense.paid_by_name
                                    ? `Paid by ${expense.paid_by_name}`
                                    : `Group #${expense.group_id}`}
                            </span>
                        </div>

                        <strong>
                            ₹{Number(expense.amount).toFixed(2)}
                        </strong>
                    </div>
                ))}
            </div>
        );
    }

    function renderGroups() {
        if (loading) {
            return <div className="empty-state">Loading groups...</div>;
        }

        if (error) {
            return <div className="empty-state error-text">{error}</div>;
        }

        if (groups.length === 0) {
            return (
                <div className="empty-state">
                    <div className="empty-icon">
                        <Users size={25} />
                    </div>
                    <h4>No groups yet</h4>
                    <p>Create a group to start sharing expenses.</p>
                </div>
            );
        }

        return (
            <div className="data-list">
                {groups.slice(0, 5).map((group) => (
                    <div className="data-row" key={group.group_id}>
                        <div className="data-row-icon">
                            <Users size={18} />
                        </div>

                        <div className="data-row-info">
                            <strong>{group.group_name}</strong>
                            <span>Group #{group.group_id}</span>
                        </div>
                    </div>
                ))}
            </div>
        );
    }

    return (
        <div className="app-layout">

            {sidebarOpen && (
                <div
                    className="sidebar-overlay"
                    onClick={() => setSidebarOpen(false)}
                />
            )}

            <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>

                <div className="brand">
                    <div className="brand-icon">
                        <IndianRupee size={23} />
                    </div>

                    <span>
                        Split<span className="brand-highlight">Mate</span>
                    </span>

                    <button
                        className="close-sidebar"
                        onClick={() => setSidebarOpen(false)}
                        aria-label="Close menu"
                    >
                        <X size={20} />
                    </button>
                </div>

                <div className="workspace-label">WORKSPACE</div>

                <nav className="navigation">
                    {navigation.map((item) => {
                        const Icon = item.icon;

                        return (
                            <button
                                key={item.name}
                                className={`nav-item ${
                                    activePage === item.name ? 'active' : ''
                                }`}
                                onClick={() => handleNavigation(item.name)}
                            >
                                <Icon size={19} />
                                <span>{item.name}</span>
                            </button>
                        );
                    })}
                </nav>

                <div className="sidebar-bottom">
                    <button
                        className="profile profile-clickable"
                        onClick={() => handleNavigation('Profile')}
                        aria-label="Open Anishka's profile"
                    >
                        <div className="avatar">A</div>

                        <div className="profile-info">
                            <strong>Anishka</strong>
                            <span>Personal account</span>
                        </div>

                        <ChevronDown size={17} />
                    </button>
                </div>

            </aside>

            <main className="main-content">

                <header className="topbar">
                    <button
                        className="menu-button"
                        onClick={() => setSidebarOpen(true)}
                        aria-label="Open menu"
                    >
                        <Menu size={22} />
                    </button>

                    <div className="breadcrumb">
                        Workspace <span>/</span>
                        <strong>{activePage}</strong>
                    </div>

                    <div className="topbar-actions">
                        <div className="notification-wrapper">
                            <button
                                className="icon-button notification-button"
                                aria-label="Notifications"
                                onClick={() => setNotificationsOpen((open) => !open)}
                            >
                                <Bell size={19} />
                                {expenses.length > 0 && <span className="notification-dot"></span>}
                            </button>

                            {notificationsOpen && (
                                <div className="notification-panel">
                                    <div className="notification-panel-heading">
                                        <strong>Recent activity</strong>
                                        <button onClick={() => setNotificationsOpen(false)}>Close</button>
                                    </div>
                                    {expenses.length === 0 ? (
                                        <p className="notification-empty">No recent activity yet.</p>
                                    ) : (
                                        [...expenses]
                                          .sort((a, b) => Number(b.expense_id) - Number(a.expense_id))
                                          .slice(0, 5)
                                          .map((expense) => (
                                            <div className="notification-item" key={expense.expense_id}>
                                                <div className="notification-item-icon"><Receipt size={16} /></div>
                                                <div>
                                                    <strong>New expense: {expense.description}</strong>
                                                    <span>{formatCurrency(expense.amount)} · {expense.paid_by_name || 'Group expense'}</span>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>

                        <button
                            className="topbar-avatar"
                            onClick={() => handleNavigation('Profile')}
                            aria-label="Open profile"
                        >
                            A
                        </button>
                    </div>
                </header>

                <div className="page-container">

                    <section className="page-heading">
                        <div>
                            <p className="eyebrow">YOUR FINANCIAL SPACE</p>

                            <h1>{activePage}</h1>

                            <p className="page-description">
                                {pageDescriptions[activePage]}
                            </p>
                        </div>

                        {['Dashboard', 'Groups', 'Expenses'].includes(activePage) && (
                            <button
                                className="primary-button"
                                onClick={activePage === 'Groups' ? openGroupForm : openExpenseForm}
                            >
                                <Plus size={18} />
                                {activePage === 'Groups' ? 'Create group' : 'Add expense'}
                            </button>
                        )}
                    </section>

                    {activePage === 'Dashboard' && (
                        <>
                            <section className="summary-grid">

                                <div className="summary-card">
                                    <div className="summary-top">
                                        <span>Total balance</span>
                                        <div className="summary-icon purple">
                                            <Wallet size={20} />
                                        </div>
                                    </div>
                                    <h2>{dashboardBalancesLoading ? '...' : `₹${Math.abs(dashboardBalanceTotals.net).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</h2>
                                    <p>{dashboardBalancesLoading ? 'Calculating your balance' : dashboardBalanceTotals.net > 0 ? 'You are net owed across groups' : dashboardBalanceTotals.net < 0 ? 'You owe more than you are owed' : 'You are settled across groups'}</p>
                                </div>

                                <div className="summary-card">
                                    <div className="summary-top">
                                        <span>You owe</span>
                                        <div className="summary-icon orange">
                                            <ArrowUpRight size={20} />
                                        </div>
                                    </div>
                                    <h2>{dashboardBalancesLoading ? '...' : `₹${dashboardBalanceTotals.owe.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</h2>
                                    <p>Amount you need to pay</p>
                                </div>

                                <div className="summary-card">
                                    <div className="summary-top">
                                        <span>You are owed</span>
                                        <div className="summary-icon green">
                                            <ArrowDownLeft size={20} />
                                        </div>
                                    </div>
                                    <h2>{dashboardBalancesLoading ? '...' : `₹${dashboardBalanceTotals.owed.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</h2>
                                    <p>Amount others owe you</p>
                                </div>

                                <div className="summary-card">
                                    <div className="summary-top">
                                        <span>Active groups</span>
                                        <div className="summary-icon blue">
                                            <Users size={20} />
                                        </div>
                                    </div>
                                    <h2>{loading ? '...' : groups.length}</h2>
                                    <p>Groups you're participating in</p>
                                </div>

                            </section>

                            <section className="content-grid">

                                <div className="content-card recent-card">
                                    <div className="card-heading">
                                        <div>
                                            <h3>Recent expenses</h3>
                                            <p>Your latest shared transactions</p>
                                        </div>

                                        <button
                                            className="text-button"
                                            onClick={() => handleNavigation('Expenses')}
                                        >
                                            View all
                                        </button>
                                    </div>

                                    {renderExpenses()}
                                </div>

                                <div className="content-card groups-card">
                                    <div className="card-heading">
                                        <div>
                                            <h3>Your groups</h3>
                                            <p>Manage shared expenses</p>
                                        </div>

                                        <button
                                            className="text-button"
                                            onClick={() => handleNavigation('Groups')}
                                        >
                                            View all
                                        </button>
                                    </div>

                                    {renderGroups()}
                                </div>

                            </section>

                            <section className="bottom-card">
                                <div className="bottom-card-icon">
                                    <CreditCard size={22} />
                                </div>

                                <div>
                                    <h3>Keep your expenses organised</h3>
                                    <p>
                                        Create groups, split expenses and settle
                                        balances without the confusion.
                                    </p>
                                </div>

                                <button
                                    className="secondary-button"
                                    onClick={() => handleNavigation('Groups')}
                                >
                                    Explore groups
                                </button>
                            </section>
                        </>
                    )}

                    {activePage === 'Groups' && (
                        <section className="content-card">
                            <div className="card-heading">
                                <div>
                                    <h3>Your groups</h3>
                                    <p>Groups retrieved from your database</p>
                                </div>
                            </div>
                            {renderGroups()}
                        </section>
                    )}

                    {activePage === 'Expenses' && (
                        <section className="content-card">
                            <div className="card-heading">
                                <div>
                                    <h3>All expenses</h3>
                                    <p>Expenses retrieved from your database</p>
                                </div>
                            </div>
                            {renderExpenses()}
                        </section>
                    )}

                    {activePage === 'Balances' && (
                        <section className="content-card balances-section">
                            <div className="card-heading balances-heading">
                                <div>
                                    <h3>Group balances</h3>
                                    <p>See how much each member has paid, owes, or is owed.</p>
                                </div>

                                <select
                                    className="balance-group-select"
                                    value={balanceGroupId}
                                    onChange={(e) => setBalanceGroupId(e.target.value)}
                                    aria-label="Select group for balances"
                                >
                                    <option value="">Select a group</option>
                                    {groups.map((group) => (
                                        <option key={group.group_id} value={group.group_id}>
                                            {group.group_name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {!loading && groups.length === 0 && (
                                <div className="empty-state">
                                    <div className="empty-icon"><Users size={25} /></div>
                                    <h4>No groups available</h4>
                                    <p>Create a group before viewing balances.</p>
                                </div>
                            )}

                            {balancesLoading && (
                                <div className="empty-state">Loading balances...</div>
                            )}

                            {balancesError && (
                                <div className="empty-state error-text">{balancesError}</div>
                            )}

                            {!balancesLoading && !balancesError && balanceGroupId && balances.length === 0 && (
                                <div className="empty-state">
                                    <div className="empty-icon"><Wallet size={25} /></div>
                                    <h4>No balance data</h4>
                                    <p>This group does not have any members yet.</p>
                                </div>
                            )}

                            {!balancesLoading && !balancesError && balances.length > 0 && (
                                <>
                                    <div className="balance-summary-row">
                                        <div className="balance-summary-item">
                                            <span>Group members</span>
                                            <strong>{balances.length}</strong>
                                        </div>
                                        <div className="balance-summary-item">
                                            <span>Total expenses paid</span>
                                            <strong>
                                                {formatCurrency(
                                                    balances.reduce((sum, member) => sum + Number(member.paid), 0)
                                                )}
                                            </strong>
                                        </div>
                                    </div>

                                    <div className="balance-table-wrapper">
                                        <table className="balance-table">
                                            <thead>
                                                <tr>
                                                    <th>Member</th>
                                                    <th>Paid</th>
                                                    <th>Share</th>
                                                    <th>Sent</th>
                                                    <th>Received</th>
                                                    <th>Balance</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {balances.map((member) => (
                                                    <tr key={member.user_id}>
                                                        <td className="balance-member-name">{member.name}</td>
                                                        <td>{formatCurrency(member.paid)}</td>
                                                        <td>{formatCurrency(member.share)}</td>
                                                        <td>{formatCurrency(member.sent)}</td>
                                                        <td>{formatCurrency(member.received)}</td>
                                                        <td>
                                                            <span className={`balance-value ${
                                                                Number(member.balance) > 0
                                                                    ? 'balance-positive'
                                                                    : Number(member.balance) < 0
                                                                        ? 'balance-negative'
                                                                        : 'balance-settled'
                                                            }`}>
                                                                {Number(member.balance) > 0
                                                                    ? `Gets back ${formatCurrency(member.balance)}`
                                                                    : Number(member.balance) < 0
                                                                        ? `Owes ${formatCurrency(Math.abs(Number(member.balance)))}`
                                                                        : 'Settled'}
                                                            </span>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>

                                    <p className="balance-explanation">
                                        Positive balance means the member should receive money.
                                        Negative balance means the member owes money.
                                    </p>
                                </>
                            )}
                        </section>
                    )}

                    {activePage === 'Settlements' && (
                        <section className="content-card settlements-section">
                            <div className="card-heading settlements-heading">
                                <div>
                                    <h3>Group settlements</h3>
                                    <p>See suggested payments and record payments made between members.</p>
                                </div>

                                <select
                                    className="balance-group-select"
                                    value={settlementGroupId}
                                    onChange={(e) => {
                                        setSettlementGroupId(e.target.value);
                                        setShowSettlementForm(false);
                                        setSettlementError('');
                                    }}
                                    aria-label="Select group for settlements"
                                >
                                    <option value="">Select a group</option>
                                    {groups.map((group) => (
                                        <option key={group.group_id} value={group.group_id}>
                                            {group.group_name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {!loading && groups.length === 0 && (
                                <div className="empty-state">
                                    <div className="empty-icon"><Users size={25} /></div>
                                    <h4>No groups available</h4>
                                    <p>Create a group before recording settlements.</p>
                                </div>
                            )}

                            {settlementLoading && (
                                <div className="empty-state">Loading settlement details...</div>
                            )}

                            {settlementError && (
                                <p className="expense-form-error">{settlementError}</p>
                            )}

                            {!settlementLoading && settlementGroupId && (
                                <>
                                    <div className="settlement-subsection">
                                        <div className="card-heading">
                                            <div>
                                                <h3>Suggested payments</h3>
                                                <p>These payments will settle the group's current outstanding balances.</p>
                                            </div>
                                            <button
                                                type="button"
                                                className="primary-button"
                                                onClick={() => openSettlementForm()}
                                                disabled={settlementMembers.length < 2}
                                            >
                                                <Plus size={17} /> Record payment
                                            </button>
                                        </div>

                                        {settlementPlan.length === 0 ? (
                                            <div className="empty-state compact-empty">
                                                <h4>Everyone is settled up</h4>
                                                <p>There are no outstanding payments for this group.</p>
                                            </div>
                                        ) : (
                                            <div className="data-list">
                                                {settlementPlan.map((payment, index) => (
                                                    <div className="data-row settlement-plan-row" key={`${payment.paid_by}-${payment.paid_to}-${index}`}>
                                                        <div className="data-row-icon">
                                                            <ArrowLeftRight size={18} />
                                                        </div>
                                                        <div className="data-row-info">
                                                            <strong>{payment.paid_by_name} pays {payment.paid_to_name}</strong>
                                                            <span>Suggested settlement</span>
                                                        </div>
                                                        <strong>{formatCurrency(payment.amount)}</strong>
                                                        <button
                                                            type="button"
                                                            className="text-button"
                                                            onClick={() => openSettlementForm(payment)}
                                                        >
                                                            Record
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {showSettlementForm && (
                                        <form className="settlement-form" onSubmit={handleCreateSettlement}>
                                            <h3>Record a payment</h3>
                                            <div className="settlement-form-grid">
                                                <div>
                                                    <label>Paid by</label>
                                                    <select
                                                        value={settlementPaidBy}
                                                        onChange={(e) => setSettlementPaidBy(e.target.value)}
                                                        required
                                                    >
                                                        <option value="">Select member</option>
                                                        {settlementMembers.map((member) => (
                                                            <option key={member.user_id} value={member.user_id}>
                                                                {member.name}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label>Paid to</label>
                                                    <select
                                                        value={settlementPaidTo}
                                                        onChange={(e) => setSettlementPaidTo(e.target.value)}
                                                        required
                                                    >
                                                        <option value="">Select member</option>
                                                        {settlementMembers.map((member) => (
                                                            <option key={member.user_id} value={member.user_id}>
                                                                {member.name}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label>Amount (₹)</label>
                                                    <input
                                                        type="number"
                                                        min="0.01"
                                                        step="0.01"
                                                        placeholder="Enter amount"
                                                        value={settlementAmount}
                                                        onChange={(e) => setSettlementAmount(e.target.value)}
                                                        required
                                                    />
                                                </div>
                                            </div>
                                            {settlementError && (
                                                <p className="expense-form-error">{settlementError}</p>
                                            )}
                                            <div className="expense-form-actions">
                                                <button
                                                    type="button"
                                                    className="expense-cancel-button"
                                                    onClick={() => setShowSettlementForm(false)}
                                                    disabled={savingSettlement}
                                                >
                                                    Cancel
                                                </button>
                                                <button
                                                    type="submit"
                                                    className="primary-button"
                                                    disabled={savingSettlement}
                                                >
                                                    {savingSettlement ? 'Saving...' : 'Save payment'}
                                                </button>
                                            </div>
                                        </form>
                                    )}

                                    <div className="settlement-subsection settlement-history">
                                        <div className="card-heading">
                                            <div>
                                                <h3>Payment history</h3>
                                                <p>Payments already recorded for this group.</p>
                                            </div>
                                        </div>

                                        {settlementHistory.length === 0 ? (
                                            <div className="empty-state compact-empty">
                                                <h4>No payments recorded yet</h4>
                                                <p>Recorded settlements will appear here.</p>
                                            </div>
                                        ) : (
                                            <div className="balance-table-wrapper">
                                                <table className="balance-table">
                                                    <thead>
                                                        <tr>
                                                            <th>Paid by</th>
                                                            <th>Paid to</th>
                                                            <th>Amount</th>
                                                            <th>Date</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {settlementHistory.map((payment) => (
                                                            <tr key={payment.settlement_id}>
                                                                <td className="balance-member-name">{payment.paid_by_name}</td>
                                                                <td>{payment.paid_to_name}</td>
                                                                <td>{formatCurrency(payment.amount)}</td>
                                                                <td>
                                                                    {payment.settlement_date
                                                                        ? new Date(payment.settlement_date).toLocaleDateString('en-IN')
                                                                        : '—'}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </div>
                                </>
                            )}
                        </section>
                    )}

                    {activePage === 'Profile' && (
                        <section className="content-card profile-page">
                            <div className="profile-page-header">
                                <div className="profile-page-avatar">A</div>
                                <div>
                                    <h2>Anishka</h2>
                                    <p>Personal account · SplitMate</p>
                                </div>
                            </div>

                            <div className="profile-details">
                                <div>
                                    <span>Full name</span>
                                    <strong>{users.find((user) => Number(user.user_id) === 1)?.name || 'Anishka'}</strong>
                                </div>
                                <div>
                                    <span>Email address</span>
                                    <strong>{users.find((user) => Number(user.user_id) === 1)?.email || 'anishka@example.com'}</strong>
                                </div>
                                <div>
                                    <span>Account ID</span>
                                    <strong>#1</strong>
                                </div>
                                <div>
                                    <span>Groups joined</span>
                                    <strong>{groups.length}</strong>
                                </div>
                            </div>
                            <p className="profile-note">Profile details are currently read-only in this version.</p>
                        </section>
                    )}

                    <footer className="footer">
                        <span>SplitMate © 2026</span>
                        <span>Made for simpler shared expenses.</span>
                    </footer>

                </div>
            </main>

            {showGroupForm && (
                <div className="expense-modal-overlay">
                    <div className="expense-modal">
                        <div className="expense-modal-header">
                            <div>
                                <h2>Create a new group</h2>
                                <p>Add people to start sharing expenses.</p>
                            </div>

                            <button
                                type="button"
                                className="expense-close-button"
                                onClick={closeGroupForm}
                                disabled={creatingGroup}
                                aria-label="Close create group form"
                            >
                                <X size={21} />
                            </button>
                        </div>

                        <form onSubmit={handleCreateGroup}>
                            <label>Group name</label>
                            <input
                                type="text"
                                placeholder="e.g. Hostel Room 302"
                                value={groupName}
                                onChange={(e) => setGroupName(e.target.value)}
                                maxLength="100"
                                required
                            />

                            <label>Members</label>
                            <p className="form-hint">
                                Anishka (you) will automatically be added as the group creator.
                                Select any other members below.
                            </p>

                            <div className="split-values">
                                {users
                                    .filter((user) => Number(user.user_id) !== 1)
                                    .map((user) => (
                                        <label
                                            className="split-value-row"
                                            key={user.user_id}
                                        >
                                            <span>{user.name}</span>
                                            <input
                                                type="checkbox"
                                                style={{ width: 'auto' }}
                                                checked={selectedMembers.includes(Number(user.user_id))}
                                                onChange={() => toggleGroupMember(user.user_id)}
                                            />
                                        </label>
                                    ))}
                                {users.filter((user) => Number(user.user_id) !== 1).length === 0 && (
                                    <p className="form-hint">No other users are available yet.</p>
                                )}
                            </div>

                            {groupError && (
                                <p className="expense-form-error">{groupError}</p>
                            )}

                            <div className="expense-form-actions">
                                <button
                                    type="button"
                                    className="expense-cancel-button"
                                    onClick={closeGroupForm}
                                    disabled={creatingGroup}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="primary-button"
                                    disabled={creatingGroup}
                                >
                                    {creatingGroup ? 'Creating...' : 'Create group'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showExpenseForm && (
                <div className="expense-modal-overlay">
                    <div className="expense-modal">

                        <div className="expense-modal-header">
                            <div>
                                <h2>Add a new expense</h2>
                                <p>Enter the details and split it with your group.</p>
                            </div>

                            <button
                                type="button"
                                className="expense-close-button"
                                onClick={closeExpenseForm}
                            >
                                <X size={21} />
                            </button>
                        </div>

                        <form onSubmit={handleCreateExpense}>

                            <label>Group</label>
                            <select
                                value={groupId}
                                onChange={(e) => setGroupId(e.target.value)}
                                required
                            >
                                <option value="">Select a group</option>
                                {groups.map((group) => (
                                    <option
                                        key={group.group_id}
                                        value={group.group_id}
                                    >
                                        {group.group_name}
                                    </option>
                                ))}
                            </select>

                            <label>Description</label>
                            <input
                                type="text"
                                placeholder="e.g. Dinner, Groceries"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                required
                            />

                            <label>Total amount (₹)</label>
                            <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                placeholder="Enter amount"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                required
                            />

                            <label>Paid by</label>
                            <select
                                value={paidBy}
                                onChange={(e) => setPaidBy(e.target.value)}
                                required
                                disabled={membersLoading || members.length === 0}
                            >
                                <option value="">Select payer</option>
                                {members.map((member) => (
                                    <option
                                        key={member.user_id}
                                        value={member.user_id}
                                    >
                                        {member.name}
                                    </option>
                                ))}
                            </select>

                            {membersLoading && (
                                <p className="form-hint">Loading group members...</p>
                            )}

                            {members.length > 0 && (
                                <>
                                    <label>Split type</label>
                                    <select
                                        value={splitType}
                                        onChange={(e) => setSplitType(e.target.value)}
                                    >
                                        <option value="equal">Equal split</option>
                                        <option value="exact">Exact amounts</option>
                                        <option value="percentage">Percentages</option>
                                    </select>

                                    {splitType !== 'equal' && (
                                        <div className="split-values">
                                            <p className="split-heading">
                                                {splitType === 'exact'
                                                    ? 'Enter each member’s share (₹)'
                                                    : 'Enter each member’s percentage (%)'}
                                            </p>

                                            {members.map((member) => (
                                                <div
                                                    className="split-value-row"
                                                    key={member.user_id}
                                                >
                                                    <span>{member.name}</span>

                                                    <input
                                                        type="number"
                                                        min="0"
                                                        step="0.01"
                                                        placeholder="0"
                                                        value={splitValues[member.user_id] ?? ''}
                                                        onChange={(e) =>
                                                            updateSplitValue(
                                                                member.user_id,
                                                                e.target.value
                                                            )
                                                        }
                                                        required
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </>
                            )}

                            {formError && (
                                <p className="expense-form-error">{formError}</p>
                            )}

                            <div className="expense-form-actions">
                                <button
                                    type="button"
                                    className="expense-cancel-button"
                                    onClick={closeExpenseForm}
                                    disabled={saving}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="primary-button"
                                    disabled={saving || membersLoading || members.length === 0}
                                >
                                    {saving ? 'Saving...' : 'Save expense'}
                                </button>
                            </div>

                        </form>
                    </div>
                </div>
            )}

        </div>
    );
}

export default App;