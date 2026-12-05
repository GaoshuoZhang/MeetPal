from pathlib import Path
p=Path(__file__).resolve().parent/'a-template.html'
s=p.read_text(encoding='utf-8')
s=s.replace('function card(x){','function card(x,compact=false){')
s=s.replace("esc(x.repeat)+'<br>'+(joined?'已加入，按计划直接参加':'到点直接参加')", "esc(x.repeat)+(compact===true?'':'<br>'+(joined?'已加入，按计划直接参加':'到点直接参加'))")
s=s.replace("mine.map(x=>'<div class=\"team-group\">'+card(x)+", "mine.map(x=>'<div class=\"team-group\">'+card(x,true)+")
p.write_text(s,encoding='utf-8')
print('Shortened repeated team-card footer without merging sentences')
