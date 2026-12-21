package com.shubh.splitter.settlements;


import com.shubh.splitter.expenses.ExpensesService;
import com.shubh.splitter.expenses.dto.MemberBalanceReport;
import com.shubh.splitter.groups.GroupSecurityService;
import com.shubh.splitter.settlements.Dtos.SettlementPlanResponse;
import com.shubh.splitter.settlements.Dtos.SettlementResponse;
import com.shubh.splitter.users.User;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class SettlementService {

    private final ExpensesService expensesService;
    private final GroupSecurityService groupSecurityService;
    public SettlementService(ExpensesService expensesService,GroupSecurityService groupSecurityService)
    {
        this.expensesService = expensesService;
        this.groupSecurityService = groupSecurityService;

    }

    private record Party(UUID userId, String name , long amountPaise){};

    @Transactional(readOnly = true)
    public SettlementPlanResponse buildPlan(UUID groupId, User currentUser)
    {
        List<MemberBalanceReport> balances = expensesService.getGroupBalance(groupId,currentUser);

        Comparator<Party> order = Comparator
                .comparingLong(Party::amountPaise).reversed()
                .thenComparing(Party::userId);

        PriorityQueue<Party> debtors = new PriorityQueue<>(order);
        PriorityQueue<Party> creditors = new PriorityQueue<>(order);

        for(MemberBalanceReport report : balances)
        {
            long net = report.netBalancePaise();
            if(net<0)
            {
                debtors.add(new Party(report.userID(),report.username(),-net));
            }
            else if(net>0){
                creditors.add(new Party(report.userID(),report.username(),net));
            }
        }

        List<SettlementResponse> Transfers = new ArrayList<>();
        long totalPaise= 0;

        while(!creditors.isEmpty()&& !debtors.isEmpty())
        {
            Party debitor = debtors.poll();
            Party creditor = creditors.poll();

            long transfer = Math.min(debitor.amountPaise(),creditor.amountPaise());
            Transfers.add(new SettlementResponse(
                    debitor.userId,creditor.userId,debitor.name,creditor.name,transfer
            ));
           totalPaise += transfer;

           long remainingDebt = debitor.amountPaise- transfer;
           long remainingCredit = creditor.amountPaise - transfer;

           if(remainingCredit >0)
           {
               creditors.add(new Party(creditor.userId,creditor.name, remainingCredit));
           }
           else if(remainingDebt>0)
           {
               debtors.add(new Party(debitor.userId, debitor.name(),remainingDebt));
           }
        }
        return new SettlementPlanResponse(
                groupId,
                totalPaise,
                Transfers.size(),
                Transfers
        );
    }

}
