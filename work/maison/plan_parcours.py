"""Plan de présentation en calques, d'après les cotes du générateur Blender."""
import ast
from pathlib import Path
from xml.etree.ElementTree import Element, SubElement, ElementTree

here = Path(__file__).resolve().parent
model = ast.parse((here / 'build_maison.py').read_text(encoding='utf-8-sig'))
constants = {n.targets[0].id: n.value for n in model.body if isinstance(n, ast.Assign)
             and isinstance(n.targets[0], ast.Name)}
svg = Element('svg', xmlns='http://www.w3.org/2000/svg', viewBox='0 0 1100 910',
              width='1100', height='910', role='img')
SubElement(svg, 'title').text = 'Maison patio — plan de visite et distribution des pièces'
SubElement(svg, 'desc').text = 'Plan de présentation tiré du modèle local. Les repères orange relient le seuil, le patio et le séjour.'

def tag(parent, name, **attrs):
    return SubElement(parent, name, {k.replace('_', '-'): str(v) for k, v in attrs.items()})

def rect(parent, x, y, w, h, fill, **attrs):
    return tag(parent, 'rect', x=x, y=y, width=w, height=h, fill=fill, **attrs)

def label(parent, x, y, words, size, fill='#323733', family='Georgia, serif', **attrs):
    el = tag(parent, 'text', x=x, y=y, fill=fill, font_size=size, font_family=family, **attrs)
    el.text = words

def xy(x, y):
    return 550 + x * 43, 458 - y * 43

def slab(parent, bounds, fill):
    x0, y0, x1, y1 = bounds
    x, y = xy(x0, y1)
    rect(parent, x, y, round((x1-x0)*43, 2), round((y1-y0)*43, 2), fill)

def literal(node):
    return ast.literal_eval(node)

paper = '#f8f5ed'
ink = '#313d37'
glass = '#668e91'
clay = '#a34e32'
rect(svg, 0, 0, 1100, 910, paper)
label(svg, 92, 53, 'MAISON PATIO     /     ÉTUDE DE VISITE', 13, family='Arial', letter_spacing=3)
label(svg, 90, 110, 'Du seuil au séjour', 46)
label(svg, 1008, 105, 'REZ-DE-CHAUSSÉE', 13, family='Arial', text_anchor='end', letter_spacing=2)
floors = tag(svg, 'g', id='sols')
rooms = literal(constants['ROOMS'])
slab(floors, (-3,-7,6,1.5), '#e6dfcb')
slab(floors, (6,-3.5,8.65,1.5), '#e6dfcb')
for key, bounds in rooms.items():
    slab(floors, bounds, '#e5e5d7' if key == 'Sejour' else '#eee9dc')

walls = tag(svg, 'g', id='murs-et-cloisons')
glazing = tag(svg, 'g', id='baies')
for statement in model.body:
    if not isinstance(statement, ast.Expr) or not isinstance(statement.value, ast.Call):
        continue
    call = statement.value
    if not isinstance(call.func, ast.Name):
        continue
    if call.func.id == 'wall':
        x0,y0,x1,y1 = map(literal, call.args[1:5])
        # Coupe horizontale à 1,10 m, le muret du patio reste visible.
        horizontal = (x1-x0) >= (y1-y0)
        low, high = (x0,x1) if horizontal else (y0,y1)
        holes = next((literal(k.value) for k in call.keywords if k.arg=='holes'), [])
        openings = sorted((a,b) for a,b,z0,z1 in holes if z0 <= 1.1 < z1)
        for a,b in openings + [(high,high)]:
            if low < a:
                slab(walls, (low,y0,a,y1) if horizontal else (x0,low,x1,a), ink)
            low = b
    elif call.func.id == 'one' and literal(call.args[0]).startswith('Pile_Pierre'):
        box = next(k.value for k in call.keywords if k.arg == 'bx')
        x0,y0,_,x1,y1 = map(literal, box.elts[:5])
        slab(walls,(x0,y0,x1,y1),ink)
    elif call.func.id in ('glazing','window'):
        axis,a,b,fixed = map(literal, call.args[1:5])
        if call.func.id == 'window':
            z0,z1 = map(literal,call.args[6:8])
            if not z0 <= 1.1 < z1:
                continue
            fixed += 0.175
        for offset in (-.035,.035):
            line = (a,fixed+offset,b,fixed+offset) if axis=='x' else (fixed+offset,a,fixed+offset,b)
            start,end = xy(*line[:2]),xy(*line[2:])
            tag(glazing,'line',x1=start[0],y1=start[1],x2=end[0],y2=end[1],stroke=glass,stroke_width=1.7)

garden = tag(svg,'g',id='massif')
cx,cy = xy(*literal(constants['TREE']))
tag(garden,'circle',cx=cx,cy=cy,r=1.82*43,fill='#d0d3b8',stroke='#969c7f',stroke_width=1)
tag(garden,'circle',cx=cx,cy=cy,r=1.68*43,fill='none',stroke='#969c7f',stroke_width=1)
labels = tag(svg,'g',id='noms')
for name,x,y,size in [('Chambre',-6,-4.5,20),('Bain',-7.45,-.1,18),('Entrée',-4.55,-.85,18),
                      ('Séjour',-5.5,4.25,26),('Repas',3,4.2,20),('Cuisine',6.9,4.2,20),
                      ('Bureau',7.48,-5.35,18),('Olivier',3,-2.7,16),('Patio',4,-5.9,24)]:
    xx,yy = xy(x,y)
    label(labels,xx,yy,name,size,text_anchor='middle')
route = tag(svg,'g',id='parcours-propose')
points = [(-2.075,-7.8),(-2.075,-5.6),(-1.6,-5.6),(-1.6,-.05),(-4.2,-.05),(-4.2,2.25),(-1.5,2.45),(-2,4.8)]
tag(route,'polyline',points=' '.join(f'{x:.1f},{y:.1f}' for x,y in (xy(*p) for p in points)),
    fill='none',stroke=clay,stroke_width=2.5,stroke_dasharray='5 5',stroke_linejoin='round')
for i,(x,y) in enumerate([points[0],points[2],points[-1]], start=1):
    xx,yy = xy(x,y)
    tag(route,'circle',cx=xx,cy=yy,r=12,fill=clay,stroke=paper,stroke_width=2)
    label(route,xx,yy+4,str(i),12,'white','Arial',text_anchor='middle')
label(svg,92,840,'1   Franchir le seuil     ·     2   Découvrir le patio     ·     3   Se retourner dans le séjour',21)
label(svg,92,874,'Parcours proposé, porte et baie ouvertes. Géométrie issue du modèle Blender. Document de présentation.',14,family='Arial')
out = here.parents[1] / 'outputs/direction-parcours'
out.mkdir(exist_ok=True)
ElementTree(svg).write(out / 'plan-de-visite.svg', encoding='utf-8', xml_declaration=True)
