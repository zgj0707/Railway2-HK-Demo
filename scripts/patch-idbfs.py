
import gzip, re, os, sys

FRAMEWORK = r"E:\aigc\Railway2_unity\\Build\\WebGL\\Build\\WebGL.framework.js.unityweb"
LIB = r"C:\Program Files\Unity\Hub\Editor\6000.6.8f1\Editor\Data\PlaybackEngines\WebGLSupport\BuildTools\Emscripten\emscripten\src\lib\libidbfs.js"

lib = open(LIB, encoding='utf-8').read()
m = re.search(r'\$IDBFS:\s*\{', lib)
if not m:
    print('NO $IDBFS'); sys.exit(1)
start = m.end() - 1
depth = 0; end = None
for i in range(start, len(lib)):
    c = lib[i]
    if c == '{': depth += 1
    elif c == '}':
        depth -= 1
        if depth == 0:
            end = i + 1; break
obj = lib[start:end]
lines = [l for l in obj.splitlines() if not re.match(r'\s*#(if|else|elif|endif|include)\b', l)]
obj = '\n'.join(lines)

# --- ES5 降级 ---
# (...args) => (expr);
def spread_arrow(mm):
    lhs, arg, expr = mm.group(1), mm.group(2), mm.group(3)
    expr = expr.replace('...' + arg, '')
    return '%s = function() { return (%s).apply(null, arguments); };' % (lhs, expr)
obj = re.sub(r'([\w.]+)\s*=\s*\(\.\.\.(\w+)\)\s*=>\s*\(([^;]+)\);', spread_arrow, obj)
# name: (a, b) => {   ->   name: function(a, b) {
obj = re.sub(r'(\w+)\s*:\s*\(([^)]*)\)\s*=>\s*\{', r'\1: function(\2) {', obj)
# name: (a) => expr   ->   name: function(a) { return expr; }
obj = re.sub(r'(\w+)\s*:\s*\(([^)]*)\)\s*=>\s*([^,\n}]+?)(?=[,\n}])', r'\1: function(\2) { return \3; }', obj)
# x.y = (a) => {   ->   x.y = function(a) {
obj = re.sub(r'([\w.]+)\s*=\s*\(([^)]*)\)\s*=>\s*\{', r'\1 = function(\2) {', obj)
# x.y = (a) => expr;
obj = re.sub(r'([\w.]+)\s*=\s*\(([^)]*)\)\s*=>\s*([^;\n]+);', r'\1 = function(\2) { return \3; };', obj)
obj = obj.replace('const ', 'var ')
obj = re.sub(r'\{\.\.\.([\w.]+)\}', r'Object.assign({}, \1)', obj)
obj = re.sub(r'\(([^()]*?)\)\s*=>\s*\{', r'function(\1) {', obj)
obj = re.sub(r'\(([^()]*?)\)\s*=>\s*([^;\n]+);', r'function(\1) { return \2; };', obj)
obj = obj.replace('check.push(...FS.readdir(path).filter(isRealDir).map(toAbsolute(path)));',
                  'check.push.apply(check, FS.readdir(path).filter(isRealDir).map(toAbsolute(path)));')
# assert 兼容
obj = obj.replace("assert(typeof indexedDB != 'undefined', 'IDBFS used, but indexedDB not supported');",
                  "if (typeof indexedDB == 'undefined') throw new Error('IDBFS used, but indexedDB not supported');")
inject = 'var IDBFS = ' + obj + ';\n'
if '=>' in inject:
    print('WARN remaining arrows:', inject.count('=>'))
if '...' in inject:
    print('WARN remaining spread:', inject.count('...'))

t = gzip.decompress(open(FRAMEWORK, 'rb').read()).decode('utf-8')
anchor = 'injectIndexedDBToAutomaticallyPersist();'
if 'var IDBFS =' in t:
    # 已注入：先移除旧注入段
    i = t.find('var IDBFS = ')
    j = t.find('injectIndexedDBToAutomaticallyPersist();', i)
    t = t[:i] + t[j:]
t = t.replace(anchor, inject + anchor, 1)
open(FRAMEWORK, 'wb').write(gzip.compress(t.encode('utf-8'), 9))
print('PATCHED es5 injected_bytes=%d new_len=%d arrows=%d' % (len(inject), len(t), inject.count('=>')))