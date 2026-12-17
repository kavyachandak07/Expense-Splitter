package com.shubh.splitter.expenses;

import com.shubh.splitter.expenses.dto.CreateExpenseRequest;
import com.shubh.splitter.expenses.dto.CreateExpenseResponse;
import com.shubh.splitter.expenses.dto.ExpenseSplitResponse;
import com.shubh.splitter.expenses.dto.SplitItemRequest;
import com.shubh.splitter.groups.GroupMemberRepository;
import com.shubh.splitter.groups.GroupRepository;
import com.shubh.splitter.groups.GroupSecurityService;
import com.shubh.splitter.groups.Groups;
import com.shubh.splitter.users.User;
import com.shubh.splitter.users.UserRepository;
import jakarta.transaction.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigInteger;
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
        groupSecurityService.assertMember(groupId, currentUser.getId());

        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "request cannot be null");
        }
        if (request.Description() == null || request.Description().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "request description cannot be entry");
        }
        if (request.paidByUserid() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "request Userid cannot be null");
        }
        if (request.totalAmount() == null || request.totalAmount() <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "request total amount is invalid");
        }
        if (request.splittype() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "splittype should be mentioned cannot be null");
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
        expense.setPaidby(currentUser);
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
                sum = Math.addExact(sum,sortedsplits.get(i).amountOwed());
                owedmoney.put(sortedsplits.get(i).userid(),sortedsplits.get(i).amountOwed());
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

}
