"""Independent reference implementation of SPEC §5 v1, used to produce golden expectations.

Regenerate (only after a deliberate logic/coefficient change, then review the diff):
    python3 -I reference.py cases.json cases.json
"""
import json, math, sys

def rnd(x): return math.floor(x + 0.5)  # JS Math.round semantics

DEP = {'A':(.12,.045,.15),'B':(.10,.04,.18),'C':(.12,.045,.15),'D':(.15,.055,.12),'SUV':(.10,.04,.18),'LCV':(.08,.035,.20)}
TIER = {'budget':.9,'mainstream':1,'premium':1.2}
KMY = {'petrol':15000,'diesel':22000,'hybrid':15000,'electric':12000}
BODY = {'excellent':1.03,'good':1,'fair':.94,'poor':.85}
MECH = {'excellent':1.02,'good':1,'fair':.90,'poor':.75}
ACC = {'none':1,'minor':.95,'major':.80}
TYRE = {'good':1,'worn':.99,'replace':.97}
ORIG = {'maroc':1,'dedouanee':1.04,'ww_importee':.95}
CITY = {'rabat':1.03}
GEAR = {'manual':1,'automatic':1.03}
COL = {'white':1,'black':1,'grey':1,'silver':1,'blue':.99,'red':.98,'beige':.98,'other':.97}
OPT = {'auto_ac':.005,'gps':.005,'leather':.01,'camera':.005,'sunroof':.01}
MARGIN = {'A':.15,'B':.14,'C':.15,'D':.18,'SUV':.15,'LCV':.13}

def value(inp, veh, date):
    y, m, _ = map(int, date.split('-'))
    age = max(0.0, y + (m - 1) / 12 - (inp['yearOfRegistration'] + .5))
    drop, rate, floor = DEP[veh['segment']]
    rate *= TIER[veh['brandTier']]
    ageM = 1 - drop * age if age <= 1 else (1 - drop) * (1 - rate) ** (age - 1)
    ageM = max(floor, ageM)
    exp = age * KMY[inp['fuel']]
    d = inp['mileageKm'] - exp
    kmM = 1 - .015 * d / 1e4 if d > 0 else 1 - .01 * d / 1e4
    kmM = min(1.1, max(.7, kmM))
    o = inp['numberOfOwners']
    own = 1.03 if o <= 1 else 1 if o == 2 else .97 if o == 3 else .94
    opt = 1 + min(sum(OPT[x] for x in set(inp['options'])), .03)
    steps = [('age', ageM), ('mileage', kmM), ('body', BODY[inp['bodyCondition']]),
             ('mechanical', MECH[inp['mechanicalCondition']]), ('accident', ACC[inp['accident']]),
             ('tyres', TYRE[inp['tyres']]), ('origin', ORIG[inp['origin']]), ('owners', own),
             ('serviceBook', 1.02 if inp['serviceBook'] else 1), ('city', CITY.get(inp['city'], 1)),
             ('gearbox', GEAR[inp['gearbox']]), ('colour', COL[inp['colour']]), ('options', opt)]
    unc = veh['newPriceMAD']
    for _, mult in steps: unc *= mult
    steps.append(('newPriceCap', min(1, .95 * veh['newPriceMAD'] / unc)))
    p = veh['newPriceMAD']; r = rnd(p); factors = []
    for k, mult in steps:
        p *= mult; n = rnd(p)
        pct = rnd((mult - 1) * 1000) / 10 + 0.0
        if pct != 0 or n - r != 0: factors.append({'key': k, 'impactPct': pct, 'impactMAD': n - r})
        r = n
    fair = r
    conf = .55
    if veh.get('newPriceIsEstimated'): conf -= .1
    if age > 15: conf -= .1
    if abs(d) / max(exp, KMY[inp['fuel']]) > .5: conf -= .05
    if inp['accident'] == 'major': conf -= .05
    conf = rnd(min(.9, max(.2, conf)) * 100) / 100
    s = .25 + (.05 - .25) * conf
    ti = rnd(fair * (1 - MARGIN[veh['segment']]))
    rng = lambda f: {'low': rnd(f * (1 - s)), 'fair': f, 'high': rnd(f * (1 + s))}
    return {'privateSale': rng(fair), 'tradeIn': rng(ti), 'dealerRetail': {'fair': rnd(fair * 1.08)},
            'confidence': conf, 'factors': factors,
            '_debug': {'ageYears': round(age, 4), 'ageMultiplier': round(ageM, 4), 'expectedKm': round(exp), 'mileageMultiplier': round(kmM, 4)}}

cases = json.load(open(sys.argv[1]))
for c in cases['cases']:
    out = value(c['input'], c['vehicle'], cases['valuationDate'])
    c['debug'] = out.pop('_debug')
    c['expected'] = out
json.dump(cases, open(sys.argv[2], 'w'), ensure_ascii=False, indent=2)
for c in cases['cases']:
    e = c['expected']; print(f"{c['id']:<28} new={c['vehicle']['newPriceMAD']:>7} fair={e['privateSale']['fair']:>7} tradeIn={e['tradeIn']['fair']:>7} conf={e['confidence']} {c['debug']}")
