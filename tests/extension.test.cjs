"use strict";
// Local simulation of extension message routing, storage, media events and popup controls.
// No browser installation or network access. Real Safari checks are listed in README.md.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { webcrypto: crypto } = require("node:crypto");
const read = name => fs.readFileSync(path.join(__dirname, "..", "Extension", name), "utf8");
const sleep = time => new Promise(resolve => setTimeout(resolve, time));
const tick = () => new Promise(resolve => setImmediate(resolve));
const speed = {};
vm.runInNewContext(read("speed.js"), speed);
const S = speed.PaceSpeed;

class Element {
  constructor() {
    this.listeners = {};
    this.children = [];
    this.attributes = {};
    this.style = {setProperty(name, value) { this[name] = value; }};
    this.classList = { toggle() {} };
    this.isConnected = true;
    this.nodeType = 1;
  }
  addEventListener(type, fn) { (this.listeners[type] ??= new Set()).add(fn); }
  removeEventListener(type, fn) { this.listeners[type]?.delete(fn); }
  emit(type, values = {}) {
    const event = {target:this, preventDefault(){this.prevented=true;}, stopPropagation(){}, ...values};
    for (const fn of this.listeners[type] ?? []) fn(event);
    return event;
  }
  appendChild(node) { this.children.push(node); }
  replaceChildren(...children) { this.children = children; }
  remove() { this.isConnected = false; }
  setAttribute(key, value) { this.attributes[key] = value; }
  toggleAttribute(key, value) { this.attributes[key] = value; }
  querySelectorAll(selector) {
    const all = this.children.flatMap(child => [child,...child.querySelectorAll("*")]);
    return selector === "video" ? all.filter(node => node instanceof Video) : all;
  }
}
class Video extends Element {
  constructor(props = {}) {
    super();
    Object.assign(this, {width:640,height:360,paused:true,ended:false,volume:1,muted:false,
      readyState:4, playbackRate:1, preservesPitch:false}, props);
  }
  getBoundingClientRect() {return {top:0,left:0,right:this.width,bottom:this.height,width:this.width,height:this.height};}
}

function system(initial = {}) {
  const store = {...initial}, storageListeners = [], frames = new Map();
  let notify;
  const storage = {
    local: {
      async get(key) {return {[key]:store[key]};},
      async set(values) {
        for (const key in values) {
          store[key] = values[key];
          storageListeners.forEach(fn => fn({[key]:{newValue:store[key]}},"local"));
        }
      },
      async remove(key) {delete store[key];storageListeners.forEach(fn=>fn({[key]:{}},"local"));}
    },
    onChanged: {addListener(fn) {storageListeners.push(fn);}}
  };
  function frame(id, media, host = "main.test") {
    const document = new Element();
    document.children = media;
    document.documentElement = new Element();
    document.createElement = () => new Element();
    let handler, observer;
    class MutationObserver {
      constructor(fn) {this.listener = fn;}
      observe() {observer = this;}
      disconnect() {observer = null;}
    }
    const window = new Element();
    window.top = id ? {} : window;
    const browser = { storage, runtime: {
      onMessage: { addListener(fn) {handler = fn;} },
      async sendMessage(message) {notify?.(message,{tab:{id:31},frameId:id});}
    }};
    const context = vm.createContext({crypto, window, document, browser, location:{hostname:host},
      HTMLVideoElement:Video, MutationObserver, performance, clearTimeout, innerWidth:1200, innerHeight:900,
      setTimeout(fn,ms){return setTimeout(fn,ms).unref();}});
    for(const script of ["speed.js","content.js"]) vm.runInContext(read(script),context);
    frames.set(id,handler);
    return {
      document,
      add(node) {document.children.push(node);observer?.listener([{addedNodes:[node]}]);},
      scan() {
        let result;
        handler({channel:"pace-v1", op:"scan", request:"test", force:true}, {}, x => result=x);
        return result.items;
      },
      send(item, op, values) {
        return new Promise(resolve => {
          const ok = handler({channel:"pace-v1", op, id:item.id, frame:item.frame,...values},{},resolve);
          if (!ok) resolve(null);
        });
      },
      key(code, extra = {}) {
        return document.emit("keydown",{isTrusted:true,altKey:true,code,composedPath:()=>[],...extra});
      }
    };
  }
  function popup() {
    const html = read("popup.html");
    const controls = {main:new Element()};
    for (const [,id] of html.matchAll(/ id="([^"]+)"/g)) controls[id] = new Element();
    const document = {
      getElementById(id) {return controls[id];},
      querySelector(key) {return controls[key];},
      createElement() {return new Element();}
    };
    const browser = {
      runtime: {onMessage:{addListener(handler){notify=handler;}}},
      tabs: {
        async query() {return [{id:31}];},
        async sendMessage(id,message,options={}) {
          assert.equal(id,31);
          return new Promise(resolve => {
            let pending = false;
            for (const [frameId,handler] of frames) {
              if (options.frameId != null && options.frameId !== frameId) continue;
              pending = handler(structuredClone(message), {}, resolve) || pending;
            }
            if (!pending) resolve();
          });
        }
      }
    };
    const context = vm.createContext({document, window:new Element(), browser, crypto, clearTimeout,
      Option:class {constructor(label,id){this.textContent=label; this.value=id;}},
      setTimeout(fn,ms) {return setTimeout(fn,ms).unref();},
      setInterval() {}});
    for(const script of ["speed.js","popup.js"]) vm.runInContext(read(script), context);
    return controls;
  }
  return {frame, popup, store};
}

test("manifest and all referenced resources are included", () => {
  const manifest=JSON.parse(read("manifest.json"));
  assert.equal(manifest.manifest_version,3);
  assert.deepEqual(manifest.permissions,["storage"]);
  assert.ok(manifest.content_scripts[0].all_frames);
  for(const name of [...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon),
      ...manifest.content_scripts[0].js,manifest.action.default_popup]) assert.ok(read(name).length);
  for(const [,file] of read("popup.html").matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(read(file).length);
});
test("speed limits, hundredths and decimal drift", () => {
  assert.equal(S.nudge(3.95,1),4);
  assert.equal(S.nudge(.3,-1),.25);
  assert.equal(S.nudge(1.1,1),1.2);
  for(const n of [0,NaN,"1",Infinity,5,null]) assert.equal(S.valid(n),false);
  assert.equal(S.label(1.25001),"1.25×");
});
test("playing beats paused, fullscreen beats playing", () => {
  const paused = {playing:false, focused:false, audible:false, area:1e6};
  const player = {...paused,playing:true,area:900};
  const full = {...paused,focused:true};
  assert.equal(S.best([paused,player]),player);
  assert.equal(S.best([player,full]),full);
  assert.equal(S.best([]),null);
});
test("one video only, preserves pitch, no automatic persistence", async () => {
  const sys=system(), a=new Video({playbackRate:1.25}), b=new Video();
  const frame=sys.frame(0,[a,b]); await tick();
  const items=frame.scan();
  assert.equal(items[0].rate,1.25);
  assert.equal((await frame.send(items[1],"set",{rate:2.35})).error,null);
  assert.equal(a.playbackRate,1.25);assert.equal(b.playbackRate,2.35);
  assert.equal(b.preservesPitch,true);assert.deepEqual(sys.store,{});
  assert.ok((await frame.send(items[1],"set",{rate:8})).error);
  b.remove();
  assert.ok((await frame.send(items[1],"set",{rate:1})).error);
});
test("shortcuts ignore text, composition, untrusted events and extra modifiers", async () => {
  const v=new Video({playbackRate:1.5}), f=system().frame(0,[v]);await tick();
  for(const extra of [{isTrusted:false},{isComposing:true},{metaKey:true},{ctrlKey:true},{shiftKey:true},
      {altKey:false},{composedPath:()=>[{isContentEditable:true}]},{composedPath:()=>[{matches:()=>true}]}]) {
    assert.ok(!f.key("BracketRight",extra).prevented);
  }
  assert.equal(v.playbackRate,1.5);
  assert.ok(f.key("BracketRight").prevented);assert.equal(v.playbackRate,1.6);
  f.key("BracketLeft");assert.equal(v.playbackRate,1.5);
  f.key("Backslash");assert.equal(v.playbackRate,1);
  f.key("Backslash",{repeat:true});assert.equal(v.playbackRate,1);
  f.key("Backslash");assert.equal(v.playbackRate,1.5);
  assert.ok(!system().frame(0,[]).key("BracketRight").prevented);
});
test("saved domain isolated, late metadata, dynamic replacement, forget", async () => {
  const sys=system(), v=new Video(), f=sys.frame(0,[v]);await tick();
  const [item]=f.scan();
  await f.send(item,"remember",{value:true});
  await f.send(item,"set",{rate:1.85});
  assert.deepEqual(sys.store,{"pace.rate.main.test":1.85});
  const other = new Video(), again=new Video();
  sys.frame(1,[other],"different.test");sys.frame(2,[again]);await tick();
  assert.equal(other.playbackRate,1);assert.equal(again.playbackRate,1.85);
  const next=new Video({readyState:0});f.add(next);next.readyState=1;next.emit("loadedmetadata");
  assert.equal(next.playbackRate,1.85);
  next.playbackRate=1.2;next.emit("play");assert.equal(next.playbackRate,1.2);
  next.emit("emptied");next.playbackRate=1;next.emit("loadedmetadata");assert.equal(next.playbackRate,1.85);
  await f.send(item,"remember",{value:false});assert.deepEqual(sys.store,{});
  const last=new Video();f.add(last);assert.equal(last.playbackRate,1);
});
test("an early popup scan does not cancel a pending preference read", async () => {
  const sys=system({"pace.rate.main.test":2}), video=new Video();
  const f=sys.frame(0,[video]);f.scan();await tick();
  assert.equal(video.playbackRate,2);
});
test("open shadow roots including newly mounted videos", async () => {
  const sys=system({"pace.rate.main.test":1.6}), f=sys.frame(0,[]);await tick();
  const host = new Element();host.shadowRoot = new Element();host.shadowRoot.host=host;
  const v=new Video();host.shadowRoot.appendChild(v);f.add(host);
  assert.equal(f.scan()[0].rate,1.6);
});
test("manual setting before metadata is re-applied on load", async () => {
  const video=new Video({readyState:0}), f=system().frame(0,[video]);await tick();
  await f.send(f.scan()[0],"set",{rate:1.35});
  video.playbackRate=1; video.readyState=2;video.emit("loadedmetadata");
  assert.equal(video.playbackRate,1.35);
});
test("lock follows explicit adjustments and stops after repeated overrides", async () => {
  const v=new Video(), f=system().frame(0,[v]);await tick();
  const item=f.scan()[0];
  await f.send(item,"lock",{value:true});await f.send(item,"set",{rate:1.75});
  for(let i=0;i<5;i++){
    v.playbackRate=1;v.emit("ratechange");await sleep(120);
    assert.equal(v.playbackRate,i<4?1.75:1);
  }
  assert.equal(f.scan()[0].locked,false);
});
test("popup finds active embedded player, switches target, updates slider and settings", async () => {
  const sys=system(), main=new Video(), embedded=new Video({paused:false});
  sys.frame(0,[main]);sys.frame(8,[embedded],"media.test");
  const ui=sys.popup();await sleep(195);
  assert.equal(ui.videos.children.length,2);assert.equal(ui.host.textContent,"media.test");
  ui.presets.children.find(el=>el.textContent==="1.5×").emit("click");await tick();
  assert.equal(embedded.playbackRate,1.5);assert.equal(main.playbackRate,1);
  ui.videos.value=ui.videos.children.find(el=>el.textContent.includes("main.test")).value;
  ui.videos.emit("change");ui.up.emit("click");await tick();
  assert.equal(main.playbackRate,1.1);assert.equal(ui.readout.textContent,"1.10");
  ui.remember.checked=true;ui.remember.emit("change");await tick();
  for(const v of [1.3,1.55,1.6,1.65]) {ui.slider.value=v;ui.slider.emit("input");}
  await tick();
  assert.equal(main.playbackRate,1.65);assert.equal(embedded.playbackRate,1.5);
  assert.equal(ui.readout.textContent,"1.65");assert.deepEqual(sys.store,{"pace.rate.main.test":1.65});
});
test("distinguish no video from no page access", async () => {
  const sys=system();sys.frame(0,[]);
  const empty=sys.popup(), blocked=system().popup();
  await sleep(360);
  assert.equal(empty.emptyTitle.textContent,"还没找到视频");
  assert.equal(blocked.emptyTitle.textContent,"暂时无法访问页面");
});
