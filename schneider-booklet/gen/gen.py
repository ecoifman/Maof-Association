import math, json, os
OUT="/home/claude/maker/project"
def P(u,v,h=0): return (320+50*(u-v), 190+28*(u+v)-56*h)
def poly(pts,fill,stroke=None,sw=1):
    s=" ".join(f"{x:.1f},{y:.1f}" for x,y in pts)
    st=f' stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"' if stroke else ''
    return f'<polygon points="{s}" fill="{fill}"{st}/>'
def box(u0,v0,u1,v1,h0,h1,top,fu,fv,stroke="#5a3d1a33"):
    t=[P(u0,v0,h1),P(u1,v0,h1),P(u1,v1,h1),P(u0,v1,h1)]
    a=[P(u1,v0,h0),P(u1,v1,h0),P(u1,v1,h1),P(u1,v0,h1)]
    b=[P(u0,v1,h0),P(u1,v1,h0),P(u1,v1,h1),P(u0,v1,h1)]
    return poly(a,fu,stroke,.7)+poly(b,fv,stroke,.7)+poly(t,top,stroke,.7)
BT,BU,BV="#F0D6A6","#D4AA68","#E3BE82"
PT,PU,PV="#E6BC82","#BF8C4C","#D19E5E"
def ell(c,rx,ry,fill,stroke=None):
    st=f' stroke="{stroke}" stroke-width=".8"' if stroke else ''
    return f'<ellipse cx="{c[0]:.1f}" cy="{c[1]:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="{fill}"{st}/>'

def room():
    U,V,H=8,6,3.0
    s=[]
    s.append(poly([P(0,0,0),P(U,0,0),P(U,V,0),P(0,V,0)],"#F1ECE2"))
    for i in range(1,V):
        a,b=P(0,i),P(U,i); s.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#0000000f"/>')
    s.append(poly([P(0,0,0),P(0,V,0),P(0,V,H),P(0,0,H)],"#cfe1fa"))
    s.append(poly([P(0,0,0),P(U,0,0),P(U,0,H),P(0,0,H)],"#e3eefc"))
    s.append(poly([P(0,0,0),P(0,V,0),P(0,V,.12),P(0,0,.12)],"#b5cdf0"))
    s.append(poly([P(0,0,0),P(U,0,0),P(U,0,.12),P(0,0,.12)],"#c4d8f5"))
    # window on left wall
    s.append(poly([P(0,4.8,1),P(0,5.8,1),P(0,5.8,2.3),P(0,4.8,2.3)],"#FFFFFF","#00000022"))
    s.append(poly([P(0,4.86,1.06),P(0,5.74,1.06),P(0,5.74,2.24),P(0,4.86,2.24)],"#D6ECF8"))
    a,b=P(0,5.3,1.06),P(0,5.3,2.24); s.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#fff" stroke-width="3"/>')
    WOOD,MET,LMET="#B8793E","#52646A","#C9D3D6"
    T={"hammer":[(WOOD,[(0,0),(.06,0),(.06,.38),(0,.38)]),(MET,[(-.1,.38),(.16,.38),(.16,.5),(-.1,.5)])],
    "saw":[(LMET,[(0,.08),(.5,.08),(.5,.3),(0,.4)]),(WOOD,[(.5,.08),(.64,.08),(.64,.4),(.5,.4)])],
    "pliers":[(MET,[(0,0),(.05,0),(.1,.32),(.15,0),(.2,0),(.14,.42),(.06,.42)]),("#f818a0",[(0,0),(.05,0),(.065,.12),(.015,.12)]),("#f818a0",[(.15,0),(.2,0),(.185,.12),(.135,.12)])],
    "screwdriver":[("#f8d030",[(0,0),(.07,0),(.07,.18),(0,.18)]),(MET,[(.025,.18),(.045,.18),(.045,.46),(.025,.46)])],
    "square":[("#f8d030",[(0,0),(.5,0),(.5,.07),(.07,.07),(.07,.42),(0,.42)])],
    "clamp":[("#0058d8",[(0,0),(.22,0),(.22,.06),(.06,.06),(.06,.3),(.22,.3),(.22,.36),(0,.36)])],
    "wrench":[(LMET,[(0,0),(.05,0),(.05,.34),(.11,.34),(.11,.46),(-.06,.46),(-.06,.34),(0,.34)])],
    "goggles":[("#00c0c8",[(0,.1),(.32,.1),(.32,.24),(0,.24)])],
    "mallet":[(WOOD,[(0,0),(.05,0),(.05,.3),(0,.3)]),("#f818a0",[(-.08,.3),(.13,.3),(.13,.46),(-.08,.46)])]}
    def board(u0,low,high):
        s.append(poly([P(u0,0,1.0),P(u0+2.4,0,1.0),P(u0+2.4,0,2.1),P(u0,0,2.1)],BT,"#8a6a3a66",1.2))
        k=u0+0.4
        while k<u0+2.4:
            a,b=P(k,0,1.0),P(k,0,2.1); s.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#b8924f55"/>'); k+=0.4
        for row,h0 in ((low,1.05),(high,1.57)):
            for kind,du in row:
                for fill,pts in T[kind]:
                    s.append(poly([P(u0+du+x,0,h0+y) for x,y in pts],fill,"#00000030",.5))
    board(1.2,[("hammer",.3),("pliers",.62),("saw",.95),("wrench",1.78),("clamp",2.05)],
               [("square",.12),("screwdriver",.78),("screwdriver",.92),("goggles",1.1),("mallet",1.75),("wrench",2.1)])
    board(4.2,[("saw",.15),("hammer",.95),("clamp",1.3),("pliers",1.6),("screwdriver",1.95),("screwdriver",2.1)],
               [("wrench",.2),("mallet",.55),("square",.95),("goggles",1.55),("clamp",2.0)])
    items=[]
    for cx,cy in ((2.9,3.7),(5.7,3.7)):
        c=P(cx,cy,0); s.append(ell(c,80,45,"#fde3f2"))
    # cubby
    cs=[box(0,1.2,0.4,3.2,0,1.6,BT,BU,BV)]
    bins=["#f818a0","#00c0c8","#f8d030","#9db7dc","#f818a0","#f8d030"]; k=0
    for j in range(4):
        for i in range(5):
            v0=1.26+i*0.388; v1=v0+0.34; h0=0.07+j*0.39; h1=h0+0.33
            cs.append(poly([P(0.4,v0,h0),P(0.4,v1,h0),P(0.4,v1,h1),P(0.4,v0,h1)],"#A9824A"))
            if (i*3+j*2)%3==0:
                cs.append(poly([P(0.4,v0+.04,h0),P(0.4,v1-.04,h0),P(0.4,v1-.04,h0+.17),P(0.4,v0+.04,h0+.17)],bins[k%len(bins)])); k+=1
    items.append((2.4,"".join(cs)))
    # 3D printer station
    pr=[]
    tu0,tu1,tv0,tv1=0.05,0.7,3.5,4.5
    for (u,v) in sorted([(tu0,tv0),(tu1-.07,tv0),(tu0,tv1-.07),(tu1-.07,tv1-.07)],key=lambda t:t[0]+t[1]):
        pr.append(box(u,v,u+.07,v+.07,0,0.7,PT,PU,PV))
    pr.append(box(tu0,tv0,tu1,tv1,0.7,0.76,BT,BU,BV))
    D="#2f3b3f"
    pr.append(box(.18,3.7,.56,4.3,0.76,0.8,"#52646A","#3b484c","#46545a"))
    for (u,v) in sorted([(.18,3.7),(.53,3.7),(.18,4.27),(.53,4.27)],key=lambda t:t[0]+t[1]):
        pr.append(box(u,v,u+.03,v+.03,0.8,1.3,"#444",D,"#3a464a"))
    pr.append(box(.26,3.86,.4,4.04,0.8,1.0,"#00c0c8","#009aa1","#00adb4"))
    pr.append(box(.18,3.7,.56,4.3,1.3,1.35,"#52646A","#3b484c","#46545a"))
    pr.append(box(.28,3.8,.46,4.2,1.35,1.55,"#f818a0","#c2107a","#e0128f"))
    items.append((tu0+4.0,"".join(pr)))
    # workbenches
    def bench(ul,first):
        wb=[]; ur=ul+2.4; vb,vf=0.15,0.95
        legs=[(ul,vb),(ur-.08,vb),(ul,vf-.08),(ur-.08,vf-.08)]
        for (u,v) in sorted(legs,key=lambda t:t[0]+t[1]):
            wb.append(box(u,v,u+.08,v+.08,0.07,0.55,PT,PU,PV))
            wb.append(ell(P(u+.04,v+.04,0.03),4.5,2.6,"#2f3b3f"))
        wb.append(box(ul+.05,vb+.04,ur-.05,vf-.04,0.22,0.26,BT,BU,BV))
        wb.append(box(ul,vb,ur,vf,0.55,0.62,BT,BU,BV))
        wb.append(box(ul-.04,0.55,ul+.1,vf+.03,0.62,0.7,"#6c7a7e","#4c585b","#59666a"))
        wb.append(box(ur-.1,0.55,ur+.04,vf+.03,0.62,0.7,"#6c7a7e","#4c585b","#59666a"))
        if first:
            wb.append(box(ul+1.0,0.32,ul+1.35,0.68,0.62,0.9,"#F0D6A6","#D4AA68","#E3BE82"))
            wb.append(box(ul+.95,0.27,ul+1.4,0.73,0.9,0.95,"#f818a0","#c2107a","#e0128f"))
            wb.append(ell(P(ul+1.175,0.68,0.76),5,3.5,"#5a3d1a"))
            wb.append(box(ul+1.65,0.4,ul+1.9,0.55,0.62,0.7,"#f8d030","#CF9627","#E2A93A"))
            wb.append(box(ul+.4,0.45,ul+.8,0.7,0.62,0.66,"#00c0c8","#007e85","#00a0a8"))
        else:
            wb.append(box(ul+.5,0.3,ul+1.1,0.6,0.62,0.7,BT,BU,BV))
            wb.append(box(ul+1.4,0.35,ul+1.7,0.6,0.62,0.86,"#0058d8","#0046ad","#004fc4"))
            wb.append(box(ul+1.85,0.4,ul+2.1,0.55,0.62,0.7,"#f8d030","#CF9627","#E2A93A"))
        return "".join(wb)
    items.append((1.2+1.2+.55,bench(1.2,True)))
    items.append((4.2+1.2+.55,bench(4.2,False)))
    # tables + chairs
    for (cx,cy) in ((2.9,3.7),(5.7,3.7)):
        tb=[]
        for (du,dv) in sorted([(-.33,-.33),(.33,-.33),(-.33,.33),(.33,.33)],key=lambda t:t[0]+t[1]):
            tb.append(box(cx+du-.035,cy+dv-.035,cx+du+.035,cy+dv+.035,0.02,0.46,PT,PU,PV))
        top=P(cx,cy,0.5); bot=P(cx,cy,0.45); rx,ry=38.9,21.8
        tb.append(ell(bot,rx,ry,"#CBA063"))
        tb.append(f'<rect x="{top[0]-rx:.1f}" y="{top[1]:.1f}" width="{2*rx:.1f}" height="{bot[1]-top[1]:.1f}" fill="#CBA063"/>')
        tb.append(ell(top,rx,ry,BT,"#8a6a3a55"))
        tb.append(ell(P(cx-.15,cy-.1,0.5),12,6,"#F7E4C0"))
        items.append((cx+cy,"".join(tb)))
        for k in range(6):
            th=math.radians(30+60*k); dx=0.98*math.cos(th); dy=0.98*math.sin(th)
            u,v=cx+dx,cy+dy; ch=[]
            for (a,b) in sorted([(-.17,-.17),(.13,-.17),(-.17,.13),(.13,.13)],key=lambda t:t[0]+t[1]):
                ch.append(box(u+a,v+b,u+a+.04,v+b+.04,0,0.28,PT,PU,PV))
            seat=box(u-.19,v-.19,u+.19,v+.19,0.28,0.32,BT,BU,BV)
            if abs(dx)>=abs(dy):
                sg=1 if dx>0 else -1
                back=box(u+sg*.17-.02,v-.19,u+sg*.17+.02,v+.19,0.32,0.72,BT,BU,BV)
            else:
                sg=1 if dy>0 else -1
                back=box(u-.19,v+sg*.17-.02,u+.19,v+sg*.17+.02,0.32,0.72,BT,BU,BV)
            ch.append(back+seat if sg<0 else seat+back)
            items.append((u+v,"".join(ch)))
    items.sort(key=lambda t:t[0])
    s.extend(x for _,x in items)
    return "".join(s)

def room_svg(vb="0 0 740 600",label="הדמיית חדר המייקרים",extra=""):
    return f'<svg viewBox="{vb}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="{label}" style="display:block;width:100%;height:100%">{room()}</svg>'

def plan_svg():
    S=70; ox,oy=30,30
    X=lambda u:ox+u*S; Y=lambda v:oy+v*S
    s=[f'<svg viewBox="0 0 620 480" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="תכנית החדר מלמעלה" style="display:block;width:100%;height:auto">']
    s.append(f'<rect x="{X(0)}" y="{Y(0)}" width="{8*S}" height="{6*S}" fill="#f5f8fc"/>')
    for i in range(1,8): s.append(f'<line x1="{X(i)}" y1="{Y(0)}" x2="{X(i)}" y2="{Y(6)}" stroke="#0000000c"/>')
    for i in range(1,6): s.append(f'<line x1="{X(0)}" y1="{Y(i)}" x2="{X(8)}" y2="{Y(i)}" stroke="#0000000c"/>')
    c=(X(7.0),Y(2.2)); s.append(f'<circle cx="{c[0]}" cy="{c[1]}" r="{.75*S}" fill="#00c0c818" stroke="#007e85" stroke-dasharray="6 5" stroke-width="1.6"/>')
    for u0 in (1.2,4.2):
        s.append(f'<rect x="{X(u0)}" y="{Y(0)}" width="{2.4*S}" height="9" fill="#D4AA68" stroke="#7a5a2a"/>')
        s.append(f'<rect x="{X(u0)}" y="{Y(.15)}" width="{2.4*S}" height="{.8*S}" fill="#F0D6A6" stroke="#7a5a2a" stroke-width="1.5"/>')
        s.append(f'<rect x="{X(u0)-4}" y="{Y(.55)}" width="14" height="{.4*S}" fill="#52646A"/><rect x="{X(u0+2.4)-10}" y="{Y(.55)}" width="14" height="{.4*S}" fill="#52646A"/>')
    s.append(f'<rect x="{X(0)}" y="{Y(1.2)}" width="{.4*S}" height="{2*S}" fill="#D4AA68" stroke="#7a5a2a" stroke-width="1.5"/>')
    s.append(f'<rect x="{X(.05)}" y="{Y(3.5)}" width="{.65*S}" height="{S}" fill="#F0D6A6" stroke="#7a5a2a" stroke-width="1.5"/><rect x="{X(.18)}" y="{Y(3.7)}" width="{.38*S}" height="{.6*S}" fill="#f818a0" stroke="#c2107a"/>')
    s.append(f'<rect x="{X(0)-5}" y="{Y(4.8)}" width="9" height="{S}" fill="#CFE8F5" stroke="#4a7a90"/>')
    s.append(f'<path d="M {X(6.8)} {Y(6)} A {.9*S} {.9*S} 0 0 1 {X(7.7)} {Y(6)-.9*S}" fill="none" stroke="#52646A" stroke-dasharray="3 4"/>')
    s.append(f'<line x1="{X(7.7)}" y1="{Y(6)}" x2="{X(7.7)}" y2="{Y(6)-.9*S}" stroke="#52646A" stroke-width="2"/>')
    s.append(f'<rect x="{X(0)}" y="{Y(0)}" width="{8*S}" height="{6*S}" fill="none" stroke="#123e7c" stroke-width="5"/>')
    s.append(f'<line x1="{X(6.8)}" y1="{Y(6)}" x2="{X(7.7)}" y2="{Y(6)}" stroke="#f5f8fc" stroke-width="6"/>')
    for cx,cy in ((2.9,3.7),(5.7,3.7)):
        s.append(f'<circle cx="{X(cx)}" cy="{Y(cy)}" r="{.95*S}" fill="#fde3f2"/>')
        s.append(f'<circle cx="{X(cx)}" cy="{Y(cy)}" r="{.55*S}" fill="#F0D6A6" stroke="#7a5a2a" stroke-width="1.5"/>')
        for k in range(6):
            th=math.radians(30+60*k); u=cx+0.98*math.cos(th); v=cy+0.98*math.sin(th)
            s.append(f'<rect x="{X(u)-.19*S}" y="{Y(v)-.19*S}" width="{.38*S}" height="{.38*S}" rx="4" fill="#E3BE82" stroke="#7a5a2a" transform="rotate({math.degrees(th)+90:.0f} {X(u)} {Y(v)})"/>')
    def num(n,x,y):
        return f'<circle cx="{x}" cy="{y}" r="13" fill="#0058d8"/><text x="{x}" y="{y+5}" text-anchor="middle" font-family="Rubik,Arial" font-weight="700" font-size="14" fill="#fff">{n}</text>'
    s.append(num(1,X(3.9),15))
    s.append(num(2,X(2.4),Y(.55)))
    s.append(num(3,X(.2)+30,Y(2.2)))
    s.append(num(4,X(2.9),Y(3.7)))
    s.append(num(5,X(.05)+.65*S+16,Y(4.0)))
    s.append(num(6,X(0)+30,Y(5.3)))
    s.append(num(7,X(7.0),Y(2.2)))
    s.append('</svg>')
    return "".join(s)

def vig_bird():
    return '''<svg viewBox="0 0 240 170" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="בית ציפור מעץ" style="display:block;width:100%;height:100%"><rect width="240" height="170" fill="#ddf6f7"/><rect x="0" y="128" width="240" height="42" fill="#E3BE82"/><polygon points="80,60 120,28 160,60" fill="#f818a0"/><rect x="88" y="60" width="64" height="62" fill="#F0D6A6" stroke="#8a6a3a" stroke-width="1.5"/><circle cx="120" cy="88" r="11" fill="#5a3d1a"/><rect x="112" y="108" width="16" height="5" fill="#B8793E"/><rect x="176" y="112" width="34" height="10" fill="#52646A"/><rect x="176" y="100" width="8" height="12" fill="#B8793E"/><polygon points="28,124 52,124 52,112 40,100 28,112" fill="#f8d030"/></svg>'''
def vig_car():
    return '''<svg viewBox="0 0 240 170" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="מכונית מעץ עם גלגלי שיניים" style="display:block;width:100%;height:100%"><rect width="240" height="170" fill="#fff6d6"/><rect x="0" y="128" width="240" height="42" fill="#E3BE82"/><rect x="52" y="86" width="130" height="30" rx="4" fill="#0058d8"/><polygon points="82,86 96,58 150,58 164,86" fill="#9db7dc"/><circle cx="82" cy="120" r="17" fill="#2f3b3f"/><circle cx="82" cy="120" r="7" fill="#F0D6A6"/><circle cx="154" cy="120" r="17" fill="#2f3b3f"/><circle cx="154" cy="120" r="7" fill="#F0D6A6"/><g fill="none" stroke="#f818a0" stroke-width="5"><circle cx="196" cy="48" r="14"/></g><g stroke="#f818a0" stroke-width="5"><line x1="196" y1="26" x2="196" y2="32"/><line x1="196" y1="64" x2="196" y2="70"/><line x1="174" y1="48" x2="180" y2="48"/><line x1="212" y1="48" x2="218" y2="48"/></g></svg>'''
def vig_cart():
    return '''<svg viewBox="0 0 240 170" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="עגלת מייקרים לחדרי האשפוז" style="display:block;width:100%;height:100%"><rect width="240" height="170" fill="#e3eefc"/><rect x="0" y="136" width="240" height="34" fill="#D9DEE6"/><rect x="132" y="82" width="96" height="14" rx="3" fill="#fff" stroke="#8aa0b4"/><rect x="138" y="96" width="6" height="40" fill="#8aa0b4"/><rect x="216" y="96" width="6" height="40" fill="#8aa0b4"/><rect x="48" y="62" width="100" height="62" rx="4" fill="#F0D6A6" stroke="#8a6a3a" stroke-width="1.5"/><rect x="56" y="72" width="84" height="20" rx="2" fill="#D4AA68"/><rect x="56" y="98" width="84" height="20" rx="2" fill="#D4AA68"/><rect x="92" y="80" width="12" height="4" fill="#5a3d1a"/><rect x="92" y="106" width="12" height="4" fill="#5a3d1a"/><rect x="48" y="40" width="10" height="26" fill="#B8793E"/><rect x="48" y="38" width="30" height="8" rx="3" fill="#B8793E"/><circle cx="64" cy="132" r="9" fill="#2f3b3f"/><circle cx="132" cy="132" r="9" fill="#2f3b3f"/><polygon points="72,62 92,46 112,62" fill="#f818a0"/><rect x="118" y="50" width="22" height="12" fill="#00c0c8"/></svg>'''

HEAD='''<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<title>%TITLE%</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;700;800&display=swap" rel="stylesheet">
<style>
body{margin:0;font-family:'Rubik',Arial,sans-serif;color:#0b1a33}
</style>
</helmet>
'''
TAIL='''</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":794,"height":1123}}'>
class Component extends DCLogic {
renderVals() { return {}; }
}
</script>
</body>
</html>
'''
ROOT='<div dir="rtl" style="width:794px;height:1123px;box-sizing:border-box;background:#fbfcfe;display:flex;flex-direction:column;overflow:hidden;font-family:\'Rubik\',Arial,sans-serif;color:#0b1a33">'
def strip(n):
    return ('<div style="height:68px;flex:none;box-sizing:border-box;background:#fff;border-bottom:3px solid #0058d8;display:flex;align-items:center;justify-content:space-between;padding:0 48px">'
    '<img src="/_blob/4794dc5dd9d6082ca2fd98405424d6bf" alt="מעוף לחינוך" style="height:46px;width:auto;display:block">'
    f'<span style="font-size:13px;font-weight:500;color:#3e5578">חדר מייקרים · בית החולים שניידר לילדים · {n}/3</span>'
    '<img src="/_blob/80f08c20730a5d74065878223e3fbdbf" alt="דור כימיקלים" style="height:46px;width:46px;display:block"></div>')
FOOT='<div style="flex:none;height:34px;background:#e3eefc;display:flex;align-items:center;justify-content:center;font-size:12px;color:#3e5578">דוגמה להמחשה בלבד, ואינה התחייבות · הפריסה והציוד יותאמו למרחב שיוקצה בבית החולים</div>'

def page1():
    h=HEAD.replace("%TITLE%","עמוד 1 – שער")+ROOT+strip(1)
    h+='''<div style="padding:30px 56px 0;flex:none"><div style="font-size:15px;font-weight:700;color:#c2107a;letter-spacing:.5px">חוברת מידע · בחסות מעוף לחינוך</div>
<h1 style="margin:8px 0 6px;font-size:54px;line-height:1.08;font-weight:800;color:#123e7c;text-wrap:balance">חדר מייקרים בבית החולים שניידר לילדים</h1>
<div style="font-size:20px;line-height:1.4;color:#0b1a33;font-weight:500">דוגמה לחדר מייקרים שאנחנו מקימים: מרחב שבו ילד מאושפז בונה, ממציא ויוצר</div></div>
<div style="flex:1;min-height:0;margin:20px 0 0;background:#e3eefc"><img src="/_blob/3ce1eacb43e0fa6d6312d6574eba781c" alt="הדמיה של חדר המייקרים בשניידר" style="width:100%;height:100%;object-fit:cover;object-position:center;display:block"></div>
<div style="flex:none;padding:22px 56px 0;display:flex;flex-direction:column;gap:18px">
<p style="margin:0;font-size:17px;line-height:1.6;text-wrap:pretty;max-width:640px">בין טיפול לטיפול יש שעות ארוכות. בחדר המייקרים הן הופכות לזמן של יצירה: ילדים עובדים בעץ וביד, מרכיבים ובונים, וחוזרים להיות מי שהם באמת – ילדים שיוצרים. החדר בדוגמה כולל שני שולחנות עבודה, שני שולחנות קבוצתיים עגולים, כוורת אחסון, מדפסת תלת-ממד וקירות עמוסים בכלים. הרהיטים בגובה ילדים ועל גלגלים, והצוות הרפואי והטיפולי יכול להפעיל בחדר קבוצות ופעילות אישית.</p>
<div style="font-size:15px;font-weight:700;color:#123e7c;padding-bottom:20px">הצעה לשותפות: דור כימיקלים</div>
</div>'''+FOOT+'</div>\n'+TAIL
    return h

def page2():
    h=HEAD.replace("%TITLE%","עמוד 2 – המרחב")+ROOT+strip(2)
    h+='''<div style="padding:26px 56px 0;flex:none"><h2 style="margin:0 0 6px;font-size:38px;font-weight:800;color:#123e7c">חדר לדוגמה</h2>
<p style="margin:0;font-size:16px;line-height:1.55;color:#0b1a33;max-width:640px">דוגמה לחדר מייקרים שאנחנו מקימים, בחלל רגיל. החדר מחולק לאזורי עבודה, יצירה ואחסון, ובין הכול נשאר מעבר רחב לכיסאות גלגלים ולציוד רפואי.</p></div>
<div style="padding:18px 56px 0;display:flex;gap:22px;flex:none;align-items:flex-start">
<div style="width:372px;flex:none;background:#fff;border:1px solid #dce6f3;border-radius:10px;padding:10px">'''+plan_svg()+'''</div>
<div style="flex:1;display:flex;flex-direction:column;gap:7px;font-size:13px;line-height:1.4">
<div style="font-weight:800;font-size:15px;color:#c2107a">מקרא</div>
<div><b style="color:#123e7c">1 · קירות כלים.</b> שני לוחות 240×100 ס״מ עמוסים בכלים, עם ווים וחריצים לתלייה מסודרת.</div>
<div><b style="color:#123e7c">2 · שני שולחנות עבודה.</b> 240×80 ס״מ, גובה 60 ס״מ, על גלגלים, עם מלחציים בשני הצדדים.</div>
<div><b style="color:#123e7c">3 · כוורת אחסון.</b> 200 ס״מ רוחב, 160 ס״מ גובה, עומק 40 ס״מ.</div>
<div><b style="color:#123e7c">4 · שני שולחנות עגולים.</b> קוטר 110 ס״מ, שישה כיסאות לכל שולחן. לעבודה בקבוצות.</div>
<div><b style="color:#123e7c">5 · מדפסת תלת-ממד.</b> על שולחן ייעודי ליד הקיר.</div>
<div><b style="color:#123e7c">6 · אור טבעי.</b> חלון, בכפוף למרחב שיוקצה.</div>
<div><b style="color:#123e7c">7 · מעבר פנוי.</b> מקום לסיבוב כיסא גלגלים ולציוד רפואי.</div>
</div></div>
<div style="padding:16px 56px 0;flex:1;min-height:0;display:flex;flex-direction:column;gap:8px">
<div style="font-size:15px;font-weight:800;color:#123e7c;flex:none">מבט מקרוב: שולחן העבודה וקיר הכלים</div>
<div style="flex:1;min-height:0;background:#e3eefc;border-radius:10px;overflow:hidden"><img src="/_blob/3c132431ba16ef19947e138a1b03f4b0" alt="הדמיה מקרוב של שולחן העבודה וקיר הכלים" style="width:100%;height:100%;object-fit:cover;object-position:center;display:block"></div></div>
<div style="height:16px;flex:none"></div>'''+FOOT+'</div>\n'+TAIL
    return h

def page3():
    h=HEAD.replace("%TITLE%","עמוד 3 – יום בחדר ושותפות")+ROOT+strip(3)
    h+='''<div style="padding:30px 56px 0;flex:none"><h2 style="margin:0 0 6px;font-size:44px;font-weight:800;color:#123e7c">יום בחדר המייקרים</h2>
<p style="margin:0;font-size:17.5px;line-height:1.55;max-width:640px">ילדים בונים, ממציאים ומרכיבים. ולמי שלא יכול להגיע לחדר, החדר מגיע אליו.</p></div>
<div style="padding:22px 56px 0;display:flex;gap:14px;flex:none">
<div style="flex:1"><div style="height:150px;border-radius:10px;overflow:hidden">'''+vig_bird()+'''</div><div style="font-size:19px;font-weight:800;color:#123e7c;margin-top:8px">בונים</div><div style="font-size:14.5px;line-height:1.45;color:#3e5578">בית ציפור מעץ, צעד אחרי צעד, עם כלים אמיתיים בליווי מדריך.</div></div>
<div style="flex:1"><div style="height:150px;border-radius:10px;overflow:hidden"><img src="/_blob/fec17d91f8be2f7a22c5fe65386c0cc5" alt="ידיים של ילדים סביב רובוט ובלוקים בפעילות של מעוף" style="width:100%;height:100%;object-fit:cover;display:block"></div><div style="font-size:19px;font-weight:800;color:#123e7c;margin-top:8px">ממציאים</div><div style="font-size:14.5px;line-height:1.45;color:#3e5578">רובוטים ובלוקים. תמונה אמיתית מפעילות של מעוף בשטח.</div></div>
<div style="flex:1"><div style="height:150px;border-radius:10px;overflow:hidden">'''+vig_cart()+'''</div><div style="font-size:19px;font-weight:800;color:#123e7c;margin-top:8px">עד המיטה</div><div style="font-size:14.5px;line-height:1.45;color:#3e5578">עגלת מייקרים לחדרי האשפוז, לילדים שלא יכולים לצאת מהמחלקה.</div></div>
</div>
<div style="margin:24px 56px 0;height:190px;border-radius:12px;overflow:hidden;flex:none"><img src="/_blob/c1b058a6fe9da6c4829fb20dd2ef2dd1" alt="הדמיה של פינת מדפסת התלת-ממד והשולחן העגול" style="width:100%;height:100%;object-fit:cover;object-position:center 40%;display:block"></div>
<div style="margin:22px 56px 0;padding:24px 26px;background:#e3eefc;border-radius:12px;flex:none">
<div style="font-size:23px;font-weight:800;color:#123e7c;margin-bottom:8px">מי עומד מאחורי החדר</div>
<p style="margin:0;font-size:16px;line-height:1.65;text-wrap:pretty">מעוף לחינוך היא עמותה רשומה שהוקמה ב-2024. היא פועלת בחיפה, בנשר, בחוף הכרמל, בקריות ובטירת הכרמל, ביקרה בכ-200 בתי ספר והפעילה כ-50 ירידי חדשנות עבור כ-7,500 תלמידים. מעוף מביאה לחדר גם את התוכן והמדריכים: חומרי פעילות, הדרכת צוותים והפעלה מקצועית.</p></div>
<div style="margin:22px 56px 0;padding:24px 26px;background:#fde3f2;border-radius:12px;flex:none">
<div style="font-size:23px;font-weight:800;color:#c2107a;margin-bottom:10px">שותפות עם דור כימיקלים</div>
<div style="display:flex;gap:20px;font-size:15.5px;line-height:1.55">
<div style="flex:1"><b>שם על החדר.</b> חדר המייקרים נושא את שם השותפה, בשלט בכניסה ובחוברת הפעילות.</div>
<div style="flex:1"><b>חנוכה משותפת.</b> אירוע פתיחה עם הילדים, הצוות וההנהלה.</div>
<div style="flex:1"><b>עדכונים.</b> תמונות ופעילויות מהחדר לאורך השנה.</div>
</div></div>
<div style="flex:1"></div>
<div style="flex:none;padding:0 56px 18px;display:flex;justify-content:space-between;align-items:flex-end">
<div><div style="font-size:13px;color:#3e5578">לשיחה והמשך תיאום</div><div style="font-size:21px;font-weight:800;color:#123e7c">אייל קויפמן, מנכ״ל עמותת מעוף לחינוך</div><div style="font-size:17px;color:#0b1a33">054-2363473 · maof-edu.org</div></div>
<div style="font-size:12px;color:#3e5578;text-align:left">עמותת מעוף לחינוך (ע״ר) 580793099</div>
</div>'''+FOOT+'</div>\n'+TAIL
    return h

for name,fn in (("Main.dc.html",page1),("Page2.dc.html",page2),("Page3.dc.html",page3)):
    open(os.path.join(OUT,name),"w",encoding="utf-8").write(fn())
idx={"v":3,"createdOnFiles":{"v":1,"at":"2026-12-07T00:30:00Z"},"title":"חוברת מידע – חדר מייקרים בבית החולים שניידר","launch":{"view":"canvas"},"pages":[],
"boards":{"Main.dc.html":{"x":0,"y":0,"w":794,"h":1123,"title":"עמוד 1 – שער","paper":"a4"},
"Page2.dc.html":{"x":874,"y":0,"w":794,"h":1123,"title":"עמוד 2 – המרחב","paper":"a4"},
"Page3.dc.html":{"x":1748,"y":0,"w":794,"h":1123,"title":"עמוד 3 – יום בחדר ושותפות","paper":"a4"}},
"order":["Main.dc.html","Page2.dc.html","Page3.dc.html"],"notes":{},"designSystems":[]}
open(os.path.join(OUT,"canvas.json"),"w",encoding="utf-8").write(json.dumps(idx,ensure_ascii=False))
print("ok",[os.path.getsize(os.path.join(OUT,f)) for f in os.listdir(OUT)])
