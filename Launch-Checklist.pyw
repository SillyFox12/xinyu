from pathlib import Path
import tkinter as tk
import time, sys

root = Path(__file__).resolve().parent
state = root / '.check' / 'launch-progress.txt'
groups = {
    'GitHub': [
        ('rotate','Rotate exposed API key',None),
        ('local','Install new key and test a reply',None),
        ('ignore','Environment files excluded',lambda: '.env*' in (root/'.gitignore').read_text().splitlines()),
        ('audit','Review staged files for secrets',None),
        ('music','Confirm music redistribution rights',None),
        ('voice','Confirm commercial speech rights',None),
        ('license','License file', 'LICENSE*'),
        ('readme','Project README','README.md'),
        ('contrib','Contribution guide','CONTRIBUTING.md'),
        ('conduct','Code of conduct','CODE_OF_CONDUCT.md'),
        ('security','Security policy','SECURITY.md'),
        ('ci','GitHub workflow file','.github/workflows/*.y*ml'),
        ('tests','Verify unit and browser tests in CI',None),
        ('release','Publish first stable release',None)],
    'Website': [(k,t,None) for k,t in [
        ('domain','Connect domain'),('login','Enable sign-in and cloud saves'),
        ('server','Configure server-only production key'),
        ('billing','Test subscriptions and cancellation'),
        ('limits','Test quotas and spending limits'),
        ('privacy','Publish privacy policy and terms'),
        ('deploy','Deploy a stable release to beta')]],
    'Community': [
        ('fund','GitHub sponsorship file','.github/FUNDING.yml'),
        ('direct','Verify direct contributor payment links',None),
        ('mods','Publish character pack guide',None),
        ('registry','Open community directory',None)]
}
done = set(state.read_text().splitlines()) if state.exists() else {'rotate'}
def save():
    state.parent.mkdir(exist_ok=True)
    temp = state.with_suffix('.tmp')
    temp.write_text('\n'.join(sorted(done)))
    temp.replace(state)

bg, fg, green, muted = '#14232b','#f7f3ea','#77e1bc','#a2b8c2'
w = tk.Tk()
w.title('Xinyu  /  Launch')
w.configure(bg=bg,padx=16,pady=12)
w.resizable(False,False)
def label(parent,text,size,color=fg):
    return tk.Label(parent,text=text,bg=bg,fg=color,font=('Segoe UI',size,'bold'))
head=tk.Frame(w,bg=bg)
head.pack(fill='x')
label(head,'Launch checklist',14).pack(side='left')
count=label(head,'',11,green)
count.pack(side='right')
bar=tk.Canvas(w,height=5,width=324,bg='#344750',highlightthickness=0)
bar.pack(fill='x',pady=10)
tabs=tk.Frame(w,bg=bg)
tabs.pack(fill='x')
body=tk.Frame(w,bg=bg)
body.pack(fill='x',pady=8)
foot=label(w,'',9,muted)
foot.pack(anchor='w')
active='GitHub'
buttons={}
def toggle(key):
    done.symmetric_difference_update({key})
    save()
    draw()
def select(name):
    global active
    active=name
    draw()
def button(parent,action):
    return tk.Button(parent,bg=bg,fg=fg,activebackground='#294750',activeforeground=green,
                     command=action,relief='flat',bd=0,font=('Segoe UI',10),cursor='hand2')
for name in groups:
    buttons[name]=button(tabs,lambda n=name:select(n))
    buttons[name].pack(side='left',expand=True,fill='x')
rows=[]
for i in range(max(map(len,groups.values()))):
    row=button(body,None)
    row.configure(anchor='w')
    rows.append(row)
def draw():
    total=checked=0
    for name,items in groups.items():
        hits=0
        for i,(key,title,rule) in enumerate(items):
            try:
                yes=key in done if rule is None else rule() if callable(rule) else any(p.is_file() and p.stat().st_size for p in root.glob(rule))
            except OSError:
                yes=False
            hits+=yes
            if name==active:
                row=rows[i]
                row.configure(text=('☑  ' if yes else '☐  ')+title+('   · auto' if rule else ''),
                              fg=green if yes else muted if rule else fg,cursor='arrow' if rule else 'hand2',
                              command=(lambda:None) if rule else lambda k=key:toggle(k))
                row.pack(fill='x')
        if name==active:
            for row in rows[len(items):]:row.pack_forget()
        buttons[name].configure(text=f'{name}  {hits}/{len(items)}',bg='#294750' if name==active else bg)
        checked+=hits
        total+=len(items)
    count.configure(text=f'{checked} / {total}')
    bar.delete('all')
    bar.create_rectangle(0,0,max(324,bar.winfo_width())*checked/total,5,fill=green,outline='')
    foot.configure(text='File checks every 10s   ·   '+time.strftime('%H:%M:%S'))
def refresh():
    draw()
    w.after(10000,refresh)
refresh()
if '--test' in sys.argv:
    w.withdraw()
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        state=Path(d)/'progress.txt'
        for name in groups:
            buttons[name].invoke()
            assert active==name
        rows[1].invoke()
        assert set(state.read_text().splitlines())==done
        print('Tabs and persistence OK',count['text'])
    w.destroy()
else:
    w.mainloop()
