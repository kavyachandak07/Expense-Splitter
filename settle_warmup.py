def net_balance(debts):
  net={}
  for debtor, creditor, amount in debts:
    net[debtor] = net.get(debtor,0) - amount
    net[creditor] = net.get(creditor,0) + amount
  assert sum(net.values())==0
  return net


n=int(input())
debts=[]
for _ in range(n):
  debtor, creditor, amount = input().split()
  amount = int(amount)
  debts.append((debtor, creditor, amount))

print(net_balance(debts))

