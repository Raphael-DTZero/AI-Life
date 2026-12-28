# 用途：砌單一離線 HTML（three.js、相、燈資料、字體全部內嵌）。用法：npm install（第一次）→ python build.py 輸出.html；python build.py 輸出資料夾 --web 就出網站版（加離線 sw.js 同 manifest）
import base64,json,subprocess,sys,pathlib,re
H=pathlib.Path(__file__).parent; A=H/"assets"; b=lambda f:base64.b64encode((A/f).read_bytes()).decode()
js=subprocess.run(["npx","esbuild",str(H/"src/main.js"),"--bundle","--minify","--format=iife","--target=es2021","--legal-comments=inline"],capture_output=True,text=True,cwd=H,shell=sys.platform=="win32",encoding="utf-8")
if js.returncode: sys.exit(js.stderr)
data=json.dumps(dict(dusk=b("dusk.jpg"),night=b("night.jpg"),photo=b("photo.jpg"),lights=b("lights.bin"),st={f.stem[3:]:b(f.name) for f in sorted(A.glob("st_*.jpg"))},geo=json.loads((A/"geo.json").read_text())),separators=(",",":"))
s=(H/"src/index.html").read_text(encoding="utf-8")
for k,v in (("%%FONT%%",b("title.woff2")),("%%DATA%%",data),("%%JS%%",js.stdout.replace("</script","<\\/script"))): assert s.count(k)==1,k; s=s.replace(k,v)
o=pathlib.Path(sys.argv[1])
if "--web" in sys.argv:
    import hashlib
    U="https://raphael-dtzero.github.io/AI-Life/hakodate-night/"; D="由 JR 函館站行到函館山頂，一站一站打卡睇百萬夜景。A winter walk to the Hakodate night view · 函館の夜景まで歩く旅"
    s=re.sub(r'<meta name="claude:search"[^>]*>\n',"",s)
    s=s.replace("</title>\n",f"""</title>
<meta name="description" content="{D}"><meta name="author" content="Raphael-DTZero">
<meta property="og:type" content="website"><meta property="og:title" content="凍到震函館夜景"><meta property="og:description" content="{D}">
<meta property="og:url" content="{U}"><meta property="og:image" content="{U}preview.jpg"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#070b14"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="函館夜景">
<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png"><link rel="icon" href="icon-192.png">
<script>if((location.protocol==='https:'||location.hostname==='localhost')&&'serviceWorker'in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{{}}))</script>
""",1)
    o.mkdir(parents=True,exist_ok=True); w=lambda n,t:(o/n).write_text(t,encoding="utf-8",newline="\n")
    w("manifest.webmanifest",json.dumps(dict(name="凍到震函館夜景",short_name="函館夜景",description=D,lang="zh-HK",start_url="./",scope="./",display="standalone",background_color="#070b14",theme_color="#070b14",icons=[dict(src=f"icon-{n}.png",sizes=f"{n}x{n}",type="image/png",purpose="any") for n in (192,512)]),ensure_ascii=False,indent=2)+"\n")
    # 快取名跟內容行：index.html 一改，玩過嘅人就會攞到新版
    w("sw.js",(H/"sw.js").read_text(encoding="utf-8").replace("%%V%%",hashlib.md5(s.encode()).hexdigest()[:10])); o=o/"index.html"
o.write_text(s,encoding="utf-8",newline="\n"); print(o,round(len(s)/1e6,2),"MB")
