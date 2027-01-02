package com.shubh.splitter.expenses;

import com.shubh.splitter.expenses.dto.*;
import com.shubh.splitter.groups.*;
import com.shubh.splitter.users.User;
import com.shubh.splitter.users.UserRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class ExpensesService {

    private static final int TotalBps = 10_000;

    private final GroupSecurityService groupSecurityService;
    private final GroupMemberRepository groupMemberRepository;
    private final GroupRepository groupRepository;
    private final UserRepository userRepository;
    private final ExpenseRepository expenseRepository;


    public ExpensesService(GroupSecurityService groupSecurityService, GroupMemberRepository groupMemberRepository,
                            GroupRepository groupRepository,UserRepository userRepository,
                             ExpenseRepository expenseRepository)
    {
        this.groupSecurityService = groupSecurityService;
        this.groupMemberRepository =groupMemberRepository;
        this.groupRepository = groupRepository;
        this.userRepository = userRepository;
        this.expenseRepository = expenseRepository;
    }

    @Transactional
    public CreateExpenseResponse createExpense(UUID groupId, CreateExpenseRequest request, User currentUser) {
        GroupMember currentMember = groupSecurityService.assertMember(groupId, currentUser.getId());
        boolean isAdmin = currentMember.getRole() == GroupRole.ADMIN;

        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "request cannot be null");
        }
        if (request.Description() == null || request.Description().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "request description cannot be entry");
        }
        if (request.paidByUserid() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "request Userid cannot be null");
        }
        if (!isAdmin && !request.paidByUserid().equals(currentUser.getId())) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Only a group admin can create an expense paid by another member");
        }
        if (request.totalAmount() == null || request.totalAmount() <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "request total amount is invalid");
        }
        if (request.splittype() == null || request.splittype() == Splittype.SETTLEMENT) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "splitType must be EQUAL, EXACT, or PERCENTAGE");
        }
        if (request.splits() == null || request.splits().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At least one split item is required");
        }

        Groups group = groupRepository.findById(groupId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found"));

        User payer = userRepository.findById(request.paidByUserid())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Payer user not found"));

        if (!groupMemberRepository.existsByGroup_IdAndUser_Id(groupId, payer.getId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "payer is not group member");
        }
        List<SplitItemRequest> sortedsplits = request.splits().stream().peek(
                        user -> {
                            if (user == null || user.userid() == null) {
                                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "userId is required");
                            }
                            if (!groupMemberRepository.existsByGroup_IdAndUser_Id(groupId, user.userid())) {
                                throw new ResponseStatusException(
                                        HttpStatus.BAD_REQUEST, "User " + user.userid() + " is not a member of this group");
                            }
                        })
                .sorted(Comparator.comparing(SplitItemRequest::userid))
                .toList();

        Set<UUID> uniqueUserId =  new LinkedHashSet<>();
        for (SplitItemRequest item : request.splits())
        {
            if(!uniqueUserId.add(item.userid()))
            {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Duplicate userId in splits: " + item.userid());
            }
        }
        Map<UUID,User> userbyID = userRepository.findAllById(uniqueUserId).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));

        if(userbyID.size()!=uniqueUserId.size())
        {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"some Split users not found");
        }

        Map<UUID,Long> owedmoney = CalculatOwedMOney(request.totalAmount(),request.splittype(),sortedsplits);
        Map<UUID, Integer> shareBpsByUser = extractShareBps(request.splittype(), sortedsplits);

        Expense expense = new Expense();
        expense.setGroup(group);
        expense.setPaidby(payer);
        expense.setDescription(request.Description());
        expense.setTotal_amount(request.totalAmount());
        expense.setSplittype(request.splittype());
        expense.setSettlement(false);

        for (SplitItemRequest item : sortedsplits)
        {
            UUID userid = item.userid();
            ExpenseSplit split = new ExpenseSplit();
            split.setUser(userbyID.get(userid));
            split.setOwedAmountPaise(owedmoney.get(userid));
            split.setShareBps(shareBpsByUser.get(userid));
            expense.addSplit(split);
        }
        Expense saved = expenseRepository.save(expense);
        List<ExpenseSplitResponse> splitDtos = expense.getSplits().stream()
                .map(s -> new ExpenseSplitResponse(
                        s.getId(),
                        s.getUser().getId(),
                        s.getUser().getName(),
                        s.getOwedAmountPaise(),
                        s.getShareBps()
                        )
                        ).toList();

        return new CreateExpenseResponse(
                expense.getId(),
                expense.getGroup().getId(),
                expense.getPaidby().getId(),
                expense.getPaidby().getName(),
                request.Description(),
                request.totalAmount(),
                request.splittype(),
                expense.isSettlement(),
                splitDtos
        );
    }

    private Map<UUID,Long> CalculatOwedMOney(Long totalAmount,Splittype splittype,List<SplitItemRequest> sortedsplits)
    {
        Map<UUID,Long> owedmoney = new LinkedHashMap<>();
        int n = sortedsplits.size();

        if(splittype == Splittype.EQUAL)
        {
            long a = totalAmount/n;
            int remainder = (int)(totalAmount%n);
            for (int i =0;i<n;i++)
            {
                long owed = a;
                if(remainder>0)
                {
                    owed++;
                    remainder--;
                }
                owedmoney.put(sortedsplits.get(i).userid(),owed);
            }
        } else if (splittype==Splittype.EXACT) {
            long sum = 0L;
            for (int i=0;i<n;i++)
            {
                Long amountOwed = sortedsplits.get(i).amountOwed();
                if (amountOwed == null || amountOwed < 0) {
                    throw new ResponseStatusException(
                            HttpStatus.BAD_REQUEST, "amountOwed must be non-negative for EXACT split");
                }
                sum = Math.addExact(sum, amountOwed);
                owedmoney.put(sortedsplits.get(i).userid(), amountOwed);
            }
            if(sum!=totalAmount)
            {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"total exact sum is not equal to total amount");
            }
        } else if (splittype==Splittype.PERCENTAGE) {
            validateTotalShareBps(sortedsplits);
            record Rem(UUID id, long rem) {}
            List<Rem> rems = new ArrayList<>(n);
            long sumOwed = 0;
            for (SplitItemRequest s : sortedsplits) {
                long num = Math.multiplyExact(totalAmount, (long) s.shareBps());
                long base = num / TotalBps;
                owedmoney.put(s.userid(), base);
                rems.add(new Rem(s.userid(), num % TotalBps));
                sumOwed += base;
            }
            rems.sort(Comparator.comparingLong(Rem::rem).reversed().thenComparing(Rem::id));
            int leftover = (int) (totalAmount - sumOwed);
            for (int i = 0; i < leftover; i++)
                owedmoney.merge(rems.get(i).id(), 1L, Long::sum);
        }
        else {
            throw  new ResponseStatusException(HttpStatus.BAD_REQUEST,"not valid split type");
        }
     return owedmoney;
    }
    private void validateTotalShareBps(List<SplitItemRequest> sortedsplits)
    {
        int totalBps = 0;
        for (SplitItemRequest split : sortedsplits) {
            if (split.shareBps() == null || split.shareBps() < 0 || split.shareBps() > TotalBps) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "shareBps must be between 0 and 10000 for PERCENTAGE split");
            }
            totalBps += split.shareBps();
        }
        if (totalBps != TotalBps) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Total shareBps must equal 10000, got " + totalBps);
        }
    }

    private Map<UUID, Integer> extractShareBps(Splittype splitType, List<SplitItemRequest> sortedSplits) {
        Map<UUID, Integer> map = new HashMap<>();
        for (SplitItemRequest item : sortedSplits) {
            map.put(item.userid(), splitType == Splittype.PERCENTAGE ? item.shareBps() : null);
        }
        return map;
    }

    @Transactional(readOnly = true)
    public List<CreateExpenseResponse>  getGroupExpenses(UUID groupId,User currentUser) {
        groupSecurityService.assertMember(groupId,currentUser.getId());

        return expenseRepository.activeExpensesByGroupId(groupId).stream()
                .map(this::toResponse)
                .toList();
    }

    private CreateExpenseResponse toResponse(Expense expense) {
        List<ExpenseSplitResponse> splitDtos = expense.getSplits().stream()
                .map(s -> new ExpenseSplitResponse(
                        s.getId(),
                        s.getUser().getId(),
                        s.getUser().getName(),
                        s.getOwedAmountPaise(),
                        s.getShareBps()
                ))
                .toList();

        return new CreateExpenseResponse(
                expense.getId(),
                expense.getGroup().getId(),
                expense.getPaidby().getId(),
                expense.getPaidby().getName(),
                expense.getDescription(),
                expense.getTotal_amount(),
                expense.getSplittype(),
                expense.isSettlement(),
                splitDtos
        );
    }

    @Transactional(readOnly = true)
    public List<MemberBalanceReport> getGroupBalance(UUID groupId,User currentUser)
    {
        groupSecurityService.assertMember(groupId,currentUser.getId());

        List<GroupMember> members = groupMemberRepository.findByGroup_Id(groupId);

        Map<UUID ,Long> paidMap = new HashMap<>();
        for (ExpenseRepository.UserPaiseSum a : expenseRepository.sumPaidByUsersByGroupID(groupId)){
            paidMap.put(a.getUserId(),a.getTotalPaise());
        }
        Map<UUID,Long> owedMap = new HashMap<>();
        for (ExpenseRepository.UserPaiseSum a : expenseRepository.sumOwedByUserByGroupId(groupId)){
            owedMap.put(a.getUserId(), a.getTotalPaise());
        }
        Map<UUID,Long> settlementPaidMap = new HashMap<>();
        for (ExpenseRepository.UserPaiseSum a : expenseRepository.sumSettlementPaidByGroupId(groupId)){
            settlementPaidMap.put(a.getUserId(), a.getTotalPaise());
        }
        Map<UUID,Long> settlementReceivedMap = new HashMap<>();
        for (ExpenseRepository.UserPaiseSum a : expenseRepository.sumSettlementReceivedByGroupId(groupId)){
            settlementReceivedMap.put(a.getUserId(), a.getTotalPaise());
        }

        return members.stream().map(
                gm ->{
                    User user = gm.getUser();
                    Long Owed = owedMap.getOrDefault(user.getId(),0L);
                    Long Paid = paidMap.getOrDefault(user.getId(),0L);
                    Long settlementPaid = settlementPaidMap.getOrDefault(user.getId(),0L);
                    Long settlementRecieved = settlementReceivedMap.getOrDefault(user.getId(),0L);
                    return new MemberBalanceReport(
                            user.getId(),
                            user.getName(),
                            Owed,
                            Paid,
                            settlementPaid,
                            settlementRecieved,
                            Paid-Owed + settlementPaid - settlementRecieved
                    );
                }).toList();
    }

    private Expense justacheck(UUID groupId, UUID expenseId, User currentUser) {
        groupSecurityService.assertMember(groupId, currentUser.getId());

        Expense expense = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Expense not found"));

        if (!expense.getGroup().getId().equals(groupId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Expense not found in this group");
        }
        if (expense.getDeletedAt() != null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Expense already deleted");
        }
        if (expense.isSettlement() || expense.getSplittype() == Splittype.SETTLEMENT) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Settlement records cannot be modified via expense endpoints");
        }
        return expense;
    }

    @Transactional
    public void deleteExpense(UUID groupId ,UUID expenseId,User curentUser)
    {
        GroupMember currentMember = groupSecurityService.assertMember(groupId, curentUser.getId());
        Expense expense = justacheck(groupId,expenseId,curentUser);

        boolean isPayer = expense.getPaidby().getId().equals(curentUser.getId());
        boolean isAdmin = currentMember.getRole() == GroupRole.ADMIN;
        if (!isPayer && !isAdmin) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Only the payer or a group admin can delete this expense");
        }
        expense.setDeletedAt(Instant.now());
        expenseRepository.save(expense);
    }

    @Transactional
    public CreateExpenseResponse updateExpense(UUID groupId,UUID expenseId,CreateExpenseRequest request ,User currentUser)
    {
        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Request body is required");
        }
        if (request.Description() == null || request.Description().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Description is required");
        }
        if (request.totalAmount() == null || request.totalAmount() <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "totalAmountPaise must be positive");
        }
        if (request.splittype() == null || request.splittype() == Splittype.SETTLEMENT) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "splitType must be EQUAL, EXACT, or PERCENTAGE");
        }
        if (request.paidByUserid() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "paidByUserId is required");
        }
        if (request.splits() == null || request.splits().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At least one split item is required");
        }
        GroupMember currentMember = groupSecurityService.assertMember(groupId, currentUser.getId());
        Expense expense = justacheck(groupId,expenseId,currentUser);

        boolean isAdmin = currentMember.getRole() == GroupRole.ADMIN;
        boolean isPayer = expense.getPaidby().getId().equals(currentUser.getId());
        if (!isPayer && !isAdmin) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Only the payer or a group admin can update this expense");
        }
        if (!isAdmin && !request.paidByUserid().equals(currentUser.getId())) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Only a group admin can reassign the payer");
        }
        User paidby = userRepository.findById(request.paidByUserid())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"payer not found"));
        if (!groupMemberRepository.existsByGroup_IdAndUser_Id(groupId, paidby.getId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "payer is not group member");
        }

        List<SplitItemRequest> sortedspit = request.splits().stream()
                .filter(item -> item!=null && item.userid()!=null)
                .sorted(Comparator.comparing(SplitItemRequest::userid))
                .toList();

        if(sortedspit.size()!=request.splits().size())
        {
            throw  new ResponseStatusException(HttpStatus.CONFLICT,"each split must have a valid user id");
        }

        Set<UUID> uniqueUserIds = new LinkedHashSet<>();
        for (SplitItemRequest item : sortedspit) {
            if (!uniqueUserIds.add(item.userid())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Duplicate userId in splits: " + item.userid());
            }
            if (!groupMemberRepository.existsByGroup_IdAndUser_Id(groupId, item.userid())) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "User " + item.userid() + " is not a member of this group");
            }
        }

        List<UUID> userid = sortedspit.stream().map(SplitItemRequest::userid).toList();
        Map<UUID,User> UserMap = userRepository.findAllById(userid).stream()
                .collect(Collectors.toMap(User::getId,Function.identity()));

        if(userid.size()!=UserMap.size())
        {
            throw  new ResponseStatusException(HttpStatus.NOT_FOUND,"split user id not found or duplicate");
        }
        Map<UUID,Long> OwedMoneybyUser = CalculatOwedMOney(request.totalAmount(),request.splittype(),sortedspit);
        Map<UUID,Integer> ShareBpsByUser = extractShareBps(request.splittype(),sortedspit);

        expense.setSplittype(request.splittype());
        expense.setTotal_amount(request.totalAmount());
        expense.setPaidby(paidby);
        expense.setDescription(request.Description().trim());
        expense.setSettlement(false);

        expense.getSplits().clear();
        expenseRepository.saveAndFlush(expense);

        for(SplitItemRequest item : sortedspit)
        {
            UUID userid1 = item.userid();
            ExpenseSplit expenseSplit = new ExpenseSplit();
            expenseSplit.setUser(UserMap.get(userid1));
            expenseSplit.setOwedAmountPaise(OwedMoneybyUser.get(userid1));
            expenseSplit.setShareBps(ShareBpsByUser.get(userid1));
            expense.addSplit(expenseSplit);
        }
        Expense saved = expenseRepository.save(expense);
        return toResponse(saved);
     }
}
