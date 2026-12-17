package com.shubh.splitter.expenses;


import com.shubh.splitter.groups.Groups;
import com.shubh.splitter.users.User;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.AnyDiscriminatorImplicitValues;
import org.hibernate.annotations.Fetch;
import org.hibernate.annotations.LazyGroup;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "expenses")
@Getter
@Setter
public class Expense {

    @Id
    @Column(name = "id", updatable = false)
    @GeneratedValue(strategy = GenerationType.UUID)
    @Setter(AccessLevel.NONE)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "group_id",nullable = false)
    private Groups group;

    @ManyToOne(fetch = FetchType.LAZY,optional = false)
    @JoinColumn(name = "paid_by",nullable = false)
    private User paidby;

    @Column(name = "description", nullable = false)
    private String description;

    @Column(name = "total_amount_paise",nullable = false,precision = 12,scale = 2)
    private long total_amount;

    @Column(name = "split_type",nullable = false)
    @Enumerated(EnumType.STRING)
    private Splittype splittype;

    @Column(name = "is_settlement", nullable = false)
    private boolean settlement;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Setter(AccessLevel.NONE)
    private Instant createdAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @OneToMany(mappedBy = "expense", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<ExpenseSplit> splits = new ArrayList<>();

    public void addSplit(ExpenseSplit split) {
        splits.add(split);
        split.setExpense(this);
    }

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
        settlement = (splittype == Splittype.SETTLEMENT);
    }
}



