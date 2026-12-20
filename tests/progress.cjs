const fs=require('fs'),vm=require('vm'),assert=require('assert')
function run(body,stored=null){
 class Elem {constructor(){this.children=[];this.value=''}append(...v){this.children.push(...v)}replaceChildren(){this.children=[]}add(x){this.children.push(x)}}
 const els={},document={getElementById:k=>els[k]??=new Elem,querySelectorAll:()=>[els.load??=new Elem],createElement:()=>new Elem},Option=class{},localStorage={getItem(k){return k.endsWith('v4')?stored:(k.includes('-bad-')?this.backup:null)},setItem(k,v){if(k.endsWith('v4'))stored=v;else this.backup=v},removeItem(){stored=null}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/../reference/G_開発進捗管理表_Vol4.html','utf8').split('<script>')[1].split('</script>')[0]+'\n'+body,{document,localStorage,Option,assert,console,stored})
}
run("assert(locked&&bad);recovery();assert(!locked&&localStorage.backup===stored)",'broken')
run("assert(!locked&&row('B01').memo==='a'&&history3.length===0)",JSON.stringify({key:'ECLIPSE-G-v4',data:{B01:{state:'未着手',memo:'a'}},history3:[{when:42}]}))
run(`
assert.equal(get('rows').children.length,23)
assert.equal(iso(new Date('2026-12-20T23:00:00Z')),'2026-12-21')
Object.assign(row('B01'),{date:'2026-12-20',memo:'new',state:'完了'})
merge({key:key2,data:{B01:{state:'完了',memo:'old',date:'2026-12-19'}}})
assert.equal(row('B01').memo,'new');assert.equal(row('B01').state,'完了')
let dump=JSON.parse(pack());dump.data.B01.sig='altered';assert.equal(decode(dump).B01.state,'要確認')
get('scope').selectedIndex=1;draw();assert.equal(get('rows').children.length,218)
console.log('PASS G9-14 model')
`)
