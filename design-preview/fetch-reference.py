"""下载原版界面参考截图到 E 盘（仅用于本地对照研究，不进游戏产物）"""
import os
import urllib.request

OUT = r'E:/codex/chuanqi/huangdi/design-preview/reference'
os.makedirs(OUT, exist_ok=True)

IMGS = {
    'gen1-main': 'https://pics1.baidu.com/feed/fc1f4134970a304e2c4be91c86d77d80c8175c94.jpeg@f_auto?token=0b7c2b60a25ec8cedf7e11a1b2905d11',
    'gen2-login': 'https://pics4.baidu.com/feed/5243fbf2b2119313b59ae9990627d6d190238de7.jpeg@f_auto?token=211125c70d03cf2de9ca364547ca1646',
    'gen2-modes': 'https://pics7.baidu.com/feed/a2cc7cd98d1001e9a0018785da11a1ea54e79725.jpeg@f_auto?token=a5ad5fe03ed5cb14585a11ecbad3e1a0',
    'gen2-cards': 'https://pics7.baidu.com/feed/b3b7d0a20cf431ad0ea10795292976a92fdd98d5.jpeg@f_auto?token=60f235da8508a3efa485abf2195675cd',
    'gen2-emperorcard': 'https://pics2.baidu.com/feed/9345d688d43f8794b024fc8eb304d4f21ad53a58.jpeg@f_auto?token=55ee8b4f731f51f9fe4d3100f4968644',
    'gen2-ministercard': 'https://pics3.baidu.com/feed/2fdda3cc7cd98d10bc15b8be432062087aec9026.jpeg@f_auto?token=507f3be41162987c4ec2df05d246db04',
    'gen2-consortcard': 'https://pics5.baidu.com/feed/e61190ef76c6a7efa09f413495e57557f3de6609.jpeg@f_auto?token=7345d5d3cda4f32fdc13a8878962a66e',
    'gen2-difficulty': 'https://pics7.baidu.com/feed/72f082025aafa40f3af0bf92c97bd94978f01974.jpeg@f_auto?token=6522c5db044565810e97d6dc514eacea',
    'gen2-court': 'https://pics1.baidu.com/feed/b7003af33a87e950ff44921976278945fbf2b41e.jpeg@f_auto?token=ef9a9ed536e796de15030ced0cd05f50',
    'gen2-policy': 'https://pics7.baidu.com/feed/37d12f2eb9389b50a5578ba0e72a3fdbe6116eba.jpeg@f_auto?token=1b3c2e342a8b34034e976c6dbbdedd0f',
    'gen2-exam': 'https://pics1.baidu.com/feed/7a899e510fb30f24859f3fe0a88a0b45ac4b03f6.jpeg@f_auto?token=2df9528e67ebb4f10079a756c948d2c0',
    'gen2-city': 'https://pics0.baidu.com/feed/8718367adab44aed4e0ef813d1035d07a08bfbaf.jpeg@f_auto?token=9917aee9ef54885ab2536c8b00309b5a',
    'gen2-harem': 'https://pics2.baidu.com/feed/2fdda3cc7cd98d1026fc2e42432062087bec90ba.jpeg@f_auto?token=7e3390725699e4b4c93771001f9c328a',
}

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    'Referer': 'https://baijiahao.baidu.com/',
}

for name, url in IMGS.items():
    try:
        req = urllib.request.Request(url, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=25) as r:
            data = r.read()
            ctype = r.headers.get('Content-Type', '')
        ext = '.webp' if 'webp' in ctype else '.jpg'
        with open(os.path.join(OUT, name + ext), 'wb') as f:
            f.write(data)
        print(f'OK   {name:20s} {len(data)//1024:5d} KB  {ctype}')
    except Exception as e:
        print(f'FAIL {name:20s} {type(e).__name__}: {e}')
