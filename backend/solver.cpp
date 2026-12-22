#include <iostream>
#include <vector>
#include <queue>
#include <string>
#include <algorithm>

using namespace std;

struct Transfer {
    int debtor_idx;
    int creditor_idx;
    long long amount;
};

// Settles a list of (original_index, balance) pairs using two Max-Heaps.
// Guarantees at most (size - 1) transfers for any zero-sum group.
void settle_group_greedy(
    const vector<pair<int, long long>>& group,
    vector<Transfer>& out_transfers
) {
    // Max-heaps storing {positive_amount, original_index}
    priority_queue<pair<long long, int>> debtors;
    priority_queue<pair<long long, int>> creditors;

    for (int i = 0; i < (int)group.size(); i++) {
        int idx = group[i].first;
        long long bal = group[i].second;
        if (bal < 0) {
            debtors.push({-bal, idx});
        } else if (bal > 0) {
            creditors.push({bal, idx});
        }
    }

    while (!debtors.empty() && !creditors.empty()) {
        pair<long long, int> d = debtors.top();
        debtors.pop();
        pair<long long, int> c = creditors.top();
        creditors.pop();

        long long settled = min(d.first, c.first);
        out_transfers.push_back({d.second, c.second, settled});

        if (d.first > settled) {
            debtors.push({d.first - settled, d.second});
        }
        if (c.first > settled) {
            creditors.push({c.first - settled, c.second});
        }
    }
}

// Exact O(N * 2^N) Bitmask DP solver for N <= 16 active members.
// Partitions active balances into the maximum number of disjoint zero-sum subgroups.
void solve_bitmask_dp(
    const vector<pair<int, long long>>& active,
    vector<Transfer>& out_transfers
) {
    int n = (int)active.size();
    int total_masks = 1 << n;

    // 1. Precompute subset sums in O(2^N)
    vector<long long> subset_sum(total_masks, 0);
    for (int mask = 1; mask < total_masks; mask++) {
        int lsb = mask & (-mask);
        int bit = __builtin_ctz(mask);
        subset_sum[mask] = subset_sum[mask ^ lsb] + active[bit].second;
    }

    // 2. DP to find maximum zero-sum prefix partitions
    vector<int> dp(total_masks, 0);
    vector<int> parent_bit(total_masks, -1);

    for (int mask = 1; mask < total_masks; mask++) {
        int best_prev = -1;
        int best_bit = -1;

        for (int i = 0; i < n; i++) {
            if (mask & (1 << i)) {
                int prev_mask = mask ^ (1 << i);
                if (dp[prev_mask] > best_prev) {
                    best_prev = dp[prev_mask];
                    best_bit = i;
                }
            }
        }

        dp[mask] = best_prev;
        if (subset_sum[mask] == 0) {
            dp[mask] += 1;
        }
        parent_bit[mask] = best_bit;
    }

    // 3. Reconstruct disjoint zero-sum subgroups by walking parent pointers
    vector<vector<pair<int, long long>>> subgroups;
    vector<pair<int, long long>> current_group;

    int curr_mask = total_masks - 1;
    while (curr_mask > 0) {
        int bit = parent_bit[curr_mask];
        current_group.push_back(active[bit]);
        curr_mask = curr_mask ^ (1 << bit);

        if (subset_sum[curr_mask] == 0) {
            subgroups.push_back(current_group);
            current_group.clear();
        }
    }

    // 4. Settle each independent zero-sum subgroup
    for (int i = 0; i < (int)subgroups.size(); i++) {
        settle_group_greedy(subgroups[i], out_transfers);
    }
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n_total;
    if (!(cin >> n_total)) {
        return 0;
    }

    // Filter out already-settled members (balance == 0) while preserving original indices
    vector<pair<int, long long>> active;
    long long total_sum = 0;
    for (int i = 0; i < n_total; i++) {
        long long bal;
        cin >> bal;
        total_sum += bal;
        if (bal != 0) {
            active.push_back({i, bal});
        }
    }

    if (active.empty()) {
        cout << "ALREADY_SETTLED\n0\n";
        return 0;
    }

    vector<Transfer> transfers;
    string algorithm_used;

    // Use exact Bitmask DP for <= 16 active members (when zero-sum invariant holds),
    // otherwise fall back to O(N log N) Greedy Max-Heap.
    if ((int)active.size() <= 16 && total_sum == 0) {
        algorithm_used = "BITMASK_DP";
        solve_bitmask_dp(active, transfers);
    } else {
        algorithm_used = "GREEDY_HEAP";
        settle_group_greedy(active, transfers);
    }

    cout << algorithm_used << "\n";
    cout << transfers.size() << "\n";
    for (int i = 0; i < (int)transfers.size(); i++) {
        cout << transfers[i].debtor_idx << " "
             << transfers[i].creditor_idx << " "
             << transfers[i].amount << "\n";
    }

    return 0;
} 