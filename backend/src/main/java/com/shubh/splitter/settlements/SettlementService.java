package com.shubh.splitter.settlements;


import com.shubh.splitter.expenses.*;
import com.shubh.splitter.expenses.dto.MemberBalanceReport;
import com.shubh.splitter.groups.*;
import com.shubh.splitter.settlements.Dtos.CreateSettlementRequest;
import com.shubh.splitter.settlements.Dtos.SettlementPlanResponse;
import com.shubh.splitter.settlements.Dtos.SettlementRecordResponse;
import com.shubh.splitter.settlements.Dtos.SettlementResponse;
import com.shubh.splitter.users.User;
import com.shubh.splitter.users.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Service
public class SettlementService {

    private final ExpensesService expensesService;
    private final GroupSecurityService groupSecurityService;
    private final GroupMemberRepository groupMemberRepository;
    private final GroupRepository groupRepository;
    private final UserRepository userRepository;
    private final ExpenseRepository expenseRepository;
    public SettlementService(ExpensesService expensesService,GroupSecurityService groupSecurityService,
                             GroupMemberRepository groupMemberRepository ,GroupRepository groupRepository,
                             UserRepository userRepository, ExpenseRepository expenseRepository)
    {
        this.expensesService = expensesService;
        this.groupSecurityService = groupSecurityService;
        this.groupMemberRepository = groupMemberRepository;
        this.groupRepository = groupRepository;
        this.expenseRepository = expenseRepository;
        this.userRepository = userRepository;
    }

    private record Party(UUID userId, String name , long amountPaise){};

    @Transactional(readOnly = true)
    public SettlementPlanResponse buildPlan(UUID groupId, User currentUser)
    {
        GroupMember currentMember = groupSecurityService.assertMember(groupId, currentUser.getId());
        boolean isAdmin = currentMember.getRole() == GroupRole.ADMIN;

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

        while(!creditors.isEmpty()&& !debtors.isEmpty())
        {
            Party debitor = debtors.poll();
            Party creditor = creditors.poll();

            long transfer = Math.min(debitor.amountPaise(),creditor.amountPaise());
            Transfers.add(new SettlementResponse(
                    debitor.userId,creditor.userId,debitor.name,creditor.name,transfer
            ));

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
        UUID currentUserId = currentUser.getId();
        List<SettlementResponse> visibleTransfers = isAdmin
                ? Transfers
                : Transfers.stream()
                        .filter(t -> t.fromUserId().equals(currentUserId) || t.toUserId().equals(currentUserId))
                        .toList();
        long visibleTotalPaise = visibleTransfers.stream()
                .mapToLong(SettlementResponse::amountPaise)
                .sum();

        return new SettlementPlanResponse(
                groupId,
                visibleTotalPaise,
                visibleTransfers.size(),
                visibleTransfers
        );
    }

    @Transactional
    public SettlementRecordResponse recordSettlement(UUID groupId, User currentUser, CreateSettlementRequest request)
    {
        GroupMember currentMember = groupSecurityService.assertMember(groupId,currentUser.getId());
        boolean isAdmin = currentMember.getRole() == GroupRole.ADMIN;

        if (request==null || request.fromUserId()==null || request.toUserId()==null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "fromUserId and toUserId are required");
        }
        if (request.fromUserId().equals(request.toUserId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot settle with yourself");
        }
        if (!isAdmin && !currentUser.getId().equals(request.fromUserId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the payer or a group admin can record this settlement");
        }
        if (!groupMemberRepository.existsByGroup_IdAndUser_Id(groupId, request.fromUserId())
                || !groupMemberRepository.existsByGroup_IdAndUser_Id(groupId, request.toUserId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Both users must belong to the group");
        }

        Groups group = groupRepository.findById(groupId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found"));
        User fromUser = userRepository.findById(request.fromUserId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Payer not found"));
        User toUser = userRepository.findById(request.toUserId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Recipient not found"));

        Expense settlement = new Expense();
        settlement.setGroup(group);
        settlement.setPaidby(fromUser);
        settlement.setTotal_amount(request.amountPaise());
        settlement.setDescription("Settlement: " + fromUser.getName() + " -> " + toUser.getName());
        settlement.setSplittype(Splittype.SETTLEMENT);
        settlement.setSettlement(true);

        ExpenseSplit split = new ExpenseSplit();
        split.setUser(toUser);
        split.setOwedAmountPaise(request.amountPaise());
        split.setShareBps(null);
        settlement.addSplit(split);

        Expense saved = expenseRepository.save(settlement);

        return new SettlementRecordResponse(
             saved.getId(),
             groupId,
             fromUser.getId(),
             fromUser.getName(),
             toUser.getId(),
             toUser.getName(),
             saved.getTotal_amount(),
             saved.getCreatedAt()
        );
    }
    @Transactional(readOnly = true)
    public List<SettlementRecordResponse> getGroupSettlements(UUID groupId, User currentUser) {
        groupSecurityService.assertMember(groupId, currentUser.getId());
        return expenseRepository.activeSettlementsByGroupId(groupId).stream()
                .map(this::toRecordResponse)
                .toList();
    }
    private SettlementRecordResponse toRecordResponse(Expense settlement) {
        User fromUser = settlement.getPaidby();
        ExpenseSplit split = settlement.getSplits().stream()
                .findFirst()
                .orElseThrow(() -> new IllegalStateException(
                        "Settlement " + settlement.getId() + " missing recipient split"));
        User toUser = split.getUser();

        return new SettlementRecordResponse(
                settlement.getId(),
                settlement.getGroup().getId(),
                fromUser.getId(),
                fromUser.getName(),
                toUser.getId(),
                toUser.getName(),
                settlement.getTotal_amount(),
                settlement.getCreatedAt()
        );
    }
    @Transactional
    public void deleteSettlement(UUID groupId, UUID settlementId, User currentUser) {
        groupSecurityService.assertMember(groupId, currentUser.getId());

        Expense settlement = expenseRepository.findById(settlementId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Settlement not found"));
        if (!settlement.getGroup().getId().equals(groupId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Settlement not found in this group");
        }
        if (settlement.getDeletedAt() != null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Settlement already deleted");
        }
        if (!settlement.isSettlement() && settlement.getSplittype() != Splittype.SETTLEMENT) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Expense records cannot be deleted via settlement endpoints");
        }
        boolean isPayer = settlement.getPaidby().getId().equals(currentUser.getId());
        boolean isAdmin = groupMemberRepository.findByGroup_IdAndUser_Id(groupId, currentUser.getId())
                .map(member -> member.getRole() == GroupRole.ADMIN)
                .orElse(false);
        if (!isPayer && !isAdmin) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Only the payer or a group admin can delete this settlement");
        }
        settlement.setDeletedAt(Instant.now());
        expenseRepository.save(settlement);
    }
}
