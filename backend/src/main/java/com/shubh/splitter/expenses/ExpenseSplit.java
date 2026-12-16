package com.shubh.splitter.expenses;

import com.shubh.splitter.users.User;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;

import java.util.UUID;

@Entity
@Table(
        name = "expense_splits",
        uniqueConstraints = @UniqueConstraint(name = "uq_expense_user", columnNames = {"expense_id", "user_id"})
)
@Getter
@Setter
public class ExpenseSplit {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Setter(AccessLevel.NONE)
    @Column(name = "id", updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "expense_id", nullable = false)
    private Expense expense;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "owed_amount_paise", nullable = false)
    private long owedAmountPaise;

    @Column(name = "share_bps")
    private Integer shareBps;
}