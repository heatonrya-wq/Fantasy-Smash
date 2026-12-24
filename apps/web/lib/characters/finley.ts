// Mr. Finley, a shark in a good suit, at the harbour in the evening. Light comes from the upper right, as in every portrait drawn this way
// (docs/ai-owners.md, Portraits). Drawn before the kit, so it has its own two helpers.

const INK='#16233b';
const p = (d: string, f: string, w = 0, s = INK, x = '') => `<path d="${d}" fill="${f}"${w?` stroke="${s}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`:''} ${x}/>`;
const l = (d: string, w = 3, s = INK, x = '') => p(d,'none',w,s,x);
export function finley(mood: string): string {
 const an=mood==='annoyed',pl=mood==='pleased',gl=mood==='gloating',open=pl||gl;
 const tilt=an?5:gl?-9:pl?5:0, drop=an?3:gl?-3:pl?2:0, aside=an?-21:pl?-15:gl?1:-9, shrug=pl?-7:an?4:0;
 // jaw: how far the lower jaw hangs
 const j=gl?20:pl?6:0;
 const head='M46 178C36 142 34 98 54 72C74 47 112 40 143 53C167 63 187 80 190 93C192 102 181 106 167 108C160 109 155 112 152 118C141 124 130 134 129 150C129 170 134 190 138 206H44C48 196 48 188 46 178Z';
 const jaw=`M70 118C84 ${138+j} 118 ${148+j} 142 ${132+j}C150 ${126+j*.7} 155 118 160 109C132 116 98 122 70 118Z`;
 const defs=`<defs><linearGradient id="fnB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7c667"/><stop offset=".62" stop-color="#e8964f"/><stop offset=".63" stop-color="#b9674d"/><stop offset="1" stop-color="#8d4a4a"/></linearGradient>
 <linearGradient id="fnS" x1=".85" y1=".05" x2=".2" y2=".95"><stop offset="0" stop-color="#9cc0d6"/><stop offset=".38" stop-color="#6a90ae"/><stop offset="1" stop-color="#40607f"/></linearGradient>
 <linearGradient id="fnF" x1=".9" y1="0" x2=".1" y2="1"><stop offset="0" stop-color="#7fa5c0"/><stop offset="1" stop-color="#3a5674"/></linearGradient>
 <linearGradient id="fnC" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b4a78"/><stop offset="1" stop-color="#1c2647"/></linearGradient>
 <linearGradient id="fnJ" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#527592"/><stop offset=".22" stop-color="#88a4b8"/><stop offset=".5" stop-color="#c3d0d9"/><stop offset="1" stop-color="#dce5ea"/></linearGradient>
 <clipPath id="fnH"><path d="${head}"/></clipPath></defs>`;
 const bg=p('M0 0H200V200H0Z','url(#fnB)')+`<circle cx="164" cy="50" r="27" fill="#ffe3a0" opacity=".75"/>`+p('M0 126V104H12V84H16V104H30V126ZM178 126V96H183V72H186V96H200V126Z','#a75a49',0,'', 'opacity=".55"')+l('M20 134H52M150 138H196M168 148H190',2.5,'#e79a63','opacity=".6"');
 const suit=p('M4 204C8 174 24 160 58 152L132 152C166 158 188 174 194 204Z','url(#fnC)',5)
  +l('M26 204L34 172M168 204L160 168M182 204L176 178',1.4,'#6d7db0','opacity=".55"')
  ;const collar=p('M48 154C62 176 116 180 140 154L150 160L140 212H46L38 164Z','#f6f3ea',4)+p('M48 154C58 170 76 176 92 176L82 212H46L38 164Z','#c3ccda')
  +p('M50 153C62 172 78 175 94 175L80 196L46 170Z','#ffffff',4)+p('M138 153C128 170 114 175 100 175L116 195L144 168Z','#ffffff',4)
  +p('M92 174H106L111 184L104 191H95L88 184Z','#dd5742',3.5,'#4d161d')+p('M95 191H104L112 212H86Z','#c03a2c',3.5,'#4d161d')+l('M90 206L108 199',3.4,'#f6cf6b')
  +p('M44 156L30 166L34 180L52 186L84 214H40L8 204L20 170Z','#2a3760',4)+p('M144 156L160 164L156 178L140 184L118 214H150L176 204L166 166Z','#465890',4)
  +p('M154 180L159 172L164 178L170 172L173 182L171 188L155 190Z','#f6f3ea',2.6)+l('M150 190L177 186',3.2);
 const fin=p('M58 80C52 58 44 38 32 25C58 20 84 30 98 50Z','url(#fnF)',5)+p('M42 31C60 31 77 38 88 48L98 50C84 30 58 20 38 26Z','#b5d2e2',0,'','opacity=".7"')+l('M50 40C56 48 61 58 63 66M64 36C70 43 74 49 76 55',2.2,'#2f4a68');
 const shade=p('M30 184C28 130 34 90 58 68C50 96 52 128 74 148C94 164 120 160 130 150L140 210H20Z','#2c4665',0,'','opacity=".5"')
  +p('M70 118C96 124 134 116 164 107L152 118C140 124 130 134 129 150L140 210H92C66 176 58 140 70 118Z','#e8eef0')
  +p('M72 120C74 142 100 156 130 152L140 210H88C62 170 60 140 72 120Z','#a9bbca',0,'','opacity=".9"')
  +p('M74 128C92 150 122 158 150 134L150 152C126 168 96 164 78 146Z','#8398ad',0,'','opacity=".55"')
  +p('M96 48C122 42 152 54 176 76C186 85 188 92 184 95C166 74 134 58 96 56Z','#cfe5ee',0,'','opacity=".75"')
  +l('M128 60C146 65 162 75 172 86',4,'#ffffff','opacity=".55"');
 const gills=l('M50 106C44 118 46 134 53 145M60 116C55 126 57 138 63 147M71 134C69 140 70 146 74 151',3.4,'#26405f')+l('M53 108C48 119 49 133 56 143M63 118C59 127 60 138 66 145',1.6,'#9cbcd0','opacity=".7"');
 const inside=open?p(jaw,'#6b1f30',4)+p(`M92 ${132+j*.5}C104 ${126+j*.5} 128 ${124+j*.5} 142 ${124+j*.5}C140 ${132+j} 112 ${144+j} 92 ${132+j*.5}Z`,'#d2696b'):'';
 const under=`C${84-j*.2} ${140+j} 118 ${153+j} 143 ${135+j}C152 ${128+j*.7} 157 118 161 109`;
 const lip=open?p(`M58 104C58 112 62 118 68 124${under}C156 ${119+j*.4} 150 ${121+j*.8} 140 ${126+j*.8}C118 ${136+j} 92 ${130+j} 70 117Z`,'url(#fnJ)')+l(`M64 119C65 121 66 122 68 124${under}`,3.6)+l(`M74 ${127+j*.5}C92 ${139+j} 118 ${141+j} 138 ${130+j}`,2.2,'#8fa6b8','opacity=".7"'):'';
 const chin=open?'':p('M76 122C90 142 120 150 142 135C151 129 156 119 160 109C132 118 98 124 76 122Z','#eef2f1',4)+p('M80 126C94 142 118 147 138 136C128 136 104 136 80 126Z','#b4c4d0');
 const snout=l('M54 72C74 47 112 40 143 53C167 63 187 80 190 93C192 102 181 106 167 108',5.2);
 const T=(n: number)=>Array.from({length:n},(_,i)=>{const t=(i+.5)/n,x=84+t*68,y=119.5-t*7.5+Math.sin(t*3)*1,w=5.4,h=(i%2?9:12)*(1-.25*t);return p(`M${x-w} ${y+.6}L${x-1} ${y+h}L${x+w} ${y-.8}Z`,'#fffdf3',2)}).join('');
 const mouth=open?l('M66 113C76 123 116 122 162 108',4.5)
   :an?l('M74 130C92 120 124 118 158 111',4.5)+l('M74 130C70 133 69 137 71 141',3):l('M68 114C80 125 120 122 161 109',4.5)+l('M68 114C65 112 63 109 63 106',3.2)+p('M128 118L133 128L139 116Z','#fffdf3',2.4);
 const eye=(x: number,y: number,r: number,far = false)=>{const lid=an?.18:gl?.05:pl?-.1:-.05;
   const c=pl?`${l(`M${x-r} ${y+3}Q${x} ${y-r*1.1} ${x+r} ${y+2}`,4.6)}`
    :`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r*.86}" fill="#fff8e2" stroke="${INK}" stroke-width="3.4"/><circle cx="${x+(gl?-1:2)}" cy="${y+1.5}" r="${r*.52}" fill="#e0a22e"/><circle cx="${x+(gl?-1:2)}" cy="${y+1.5}" r="${r*.3}" fill="#101a2c"/><circle cx="${x+4}" cy="${y-1.6}" r="${r*.17}" fill="#fff"/>`
    +p(`M${x-r-2.4} ${y+r*lid-(an?3:0)}C${x-r} ${y-r*1.25} ${x+r} ${y-r*1.25} ${x+r+2.4} ${y+r*lid+(an?3.5:0)}Z`,far?'#8fb2ca':'#5d83a1',3.4)+l(`M${x-r*.7} ${y+r*1.12}Q${x} ${y+r*1.45} ${x+r*.7} ${y+r*1.05}`,2,'#2f4a68');
   return c};
 const brow=an?p('M84 62L118 72L120 79L84 71Z','#22385a',2.5)+p('M137 73L157 64L158 70L139 79Z','#22385a',2.5):gl?p('M86 58C98 49 110 50 119 58L118 63C108 57 98 57 87 64Z','#22385a',2.5)+p('M136 65L156 67L156 72L136 71Z','#22385a',2.5):p(`M86 ${pl?59:64}C98 ${pl?52:59} 110 ${pl?54:61} 118 ${pl?61:67}L117 ${pl?66:72}C108 ${pl?60:67} 98 ${pl?59:65} 87 ${pl?65:70}Z`,'#22385a',2.5)+p(`M138 ${pl?60:66}C146 ${pl?56:62} 152 ${pl?59:64} 156 ${pl?64:68}L155 ${pl?68:72}C150 65 145 64 139 ${pl?65:71}Z`,'#22385a',2.5);
 const nose=l('M172 90C174 92 176 92 178 90',3)+l('M161 86C163 88 165 88 167 86',2.6);
 const freck=[[80,86],[74,94],[84,96],[150,94],[158,98]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="1.7" fill="#35536f"/>`).join('');
 return defs+bg+`<g transform="rotate(${tilt/2} 100 200)">${shrug?`<g transform="translate(0 ${shrug})">${suit}</g>`:suit}<g transform="translate(${aside} ${drop}) rotate(${tilt} 90 160)">${p('M56 158C78 176 118 176 134 156L132 166C116 184 76 184 58 168Z','#101a33',0,'','opacity=".55"')}${fin}${p(head,'url(#fnS)')}<g clip-path="url(#fnH)">${shade}${freck}</g>${p(head,'none',5.2)}${gills}${chin}${inside}${lip}${open?T(7):''}${snout}${mouth}${eye(103,82,13)}${eye(147,81,9.5,true)}${brow}${nose}${l('M186 88C189 94 184 99 176 101',2.6,'#ffe7b0')}</g><g transform="translate(${aside/2} ${shrug/2})">${collar}</g></g>`;
}
