package com.shubh.splitter.expenses;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface ExpenseRepository extends JpaRepository<Expense, UUID> {

      @Query("""
              SELECT DISTINCT e FROM Expense e 
              LEFT JOIN FETCH e.splits s
              LEFT JOIN FETCH s.user 
              JOIN FETCH e.paidby
              WHERE e.group.id = :groupId
                AND e.deletedAt is NULL 
                AND e.settlement = false 
              ORDER BY e.createdAt DESC ,e.id DESC                                                 
              """)
      List<Expense> activeExpensesByGroupId(@Param("groupId") UUID groupId);

      interface UserPaiseSum {
        UUID getUserId();
        Long getTotalPaise();
       }
      @Query("""
                 SELECT e.paidby.id AS userId, COALESCE(SUM(e.total_amount), 0) AS totalPaise
                 FROM Expense e
                 WHERE e.group.id = :groupId
                 AND e.deletedAt IS NULL
                 GROUP BY e.paidby.id  
          """)
      List<UserPaiseSum> sumPaidByUsersByGroupID(@Param("groupId") UUID groupId);

      @Query("""
             SELECT s.user.id AS userId, coalesce(sum(s.owedAmountPaise),0) AS totalPaise 
             FROM ExpenseSplit s 
             JOIN s.expense e 
             WHERE e.group.id = :groupId
             AND e.deletedAt is null 
             GROUP BY s.user.id            
     """)
      List<UserPaiseSum> sumOwedByUserByGroupId(@Param("groupId") UUID groupId);
}
