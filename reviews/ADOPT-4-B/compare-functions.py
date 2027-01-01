import json,difflib,sys
L=lambda n:json.load(open(f'd/{n}.json'))
def diff(a,b):
    A,B=L(a),L(b); return {f:[l for l in difflib.unified_diff((A.get(f)or'').split('\n'),(B.get(f)or'').split('\n'),lineterm='',n=0) if not l.startswith(('---','+++','@@')) or l.startswith('---acl')] for f in sorted(set(A)|set(B)) if A.get(f)!=B.get(f)}
for a,b in [('a4_2','a2_4'),('b306_4_2','b306_2_4'),('b307_4_2','b307_2_4')]: print('ORDER',a,b,diff(a,b).keys())
d1,d2,d3=diff('base','a4'),diff('b306','b306_4'),None
print('same change on own base and 306:',d1==d2, {f for f in set(d1)|set(d2) if d1.get(f)!=d2.get(f)})
for f,l in d1.items(): print('##',f); [print('   ',x[:300]) for x in l if len(l)<60]
# both change
d2b=diff('a4','a4_2'); print('BOTH',sorted(set(d1)&set(d2b)))
# 306 base lines lost
print('base->306 changed among those', [f for f in d1 if f in diff('base','b306')], 'base->307', [f for f in d1 if f in diff('base','b307')])
