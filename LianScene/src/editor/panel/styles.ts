export const STYLE = `
.lse{position:fixed;left:12px;top:12px;z-index:100000;width:max-content;max-height:calc(100vh - 24px);display:flex;flex-direction:column;gap:0;box-sizing:border-box;color:#ece8e1;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.35);font:13px/1.4 "Segoe UI",sans-serif;overflow:hidden}
.lse.lse-on{width:min(720px,calc(100vw - 24px))}
.lse *{box-sizing:border-box}
.lse-head{height:40px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;padding:0 8px;background:#1d1d22;border-bottom:1px solid rgba(255,255,255,.06);cursor:grab;user-select:none;touch-action:none}
.lse-head:active{cursor:grabbing}
.lse-title{font-size:12px;font-weight:650;letter-spacing:.08em;color:#a8a39a;justify-self:start}
.lse-head-left{display:flex;align-items:center;gap:6px;justify-self:start;min-width:0}
.lse-head-left .lse-btn{padding:4px 8px}
.lse-usage{margin-left:8px;letter-spacing:0;font-weight:550;color:#c8c2b8}
.lse-usage.over{color:#ff7a7a}
.lse-head-center{display:flex;justify-content:center;align-items:center}
.lse-head-actions{display:flex;gap:6px;justify-self:end}
.lse-btn{border:1px solid rgba(255,255,255,.18);border-radius:7px;padding:5px 10px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.lse-btn:hover{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.28)}
.lse-btn-primary{background:#e7b15a;color:#241c10;font-weight:650;border-color:transparent}
.lse-btn-primary:hover{background:#f0c27a;border-color:transparent}
.lse-btn.on{background:#7ee0d6;color:#102422;border-color:transparent}
.lse-btn-danger{color:#f0b4ae;border-color:rgba(240,180,174,.35)}
.lse-btn-danger:hover{background:rgba(220,80,70,.18);border-color:rgba(240,180,174,.55)}
.lse-btn:disabled,.lse-btn:disabled:hover{opacity:.55;cursor:not-allowed;background:rgba(255,255,255,.04);color:#8f8a82;border-color:rgba(255,255,255,.1);font-weight:400}
.lse-body{display:none;min-height:0;flex:1}
.lse-on .lse-body{display:flex}
.lse-list-col{width:232px;min-width:232px;display:flex;flex-direction:column;gap:8px;padding:10px;border-right:1px solid rgba(255,255,255,.06);background:#131316}
.lse-list{overflow:auto;flex:1;min-height:120px;max-height:calc(100vh - 180px);display:flex;flex-direction:column}
.lse-assets{display:none;flex-direction:column;gap:2px;max-height:148px;overflow:auto;padding-top:6px;border-top:1px solid rgba(255,255,255,.06)}
.lse-assets.on{display:flex}
.lse-assets-title{color:#a8a39a;font-size:12px}
.lse-asset{display:flex;align-items:center;gap:6px;padding:3px 0}
.lse-asset-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lse-asset-state{flex:0 0 auto;color:#9a958c;font-size:12px}
.lse-asset.bad .lse-asset-state{color:#ff7a7a}
.lse-retry,.lse-drop{flex:0 0 auto;padding:2px 6px;border:1px solid rgba(255,255,255,.16);border-radius:5px;font:12px/1.4 inherit;cursor:pointer}
.lse-retry{background:#c43838;color:#fff;border-color:transparent}
.lse-drop{background:#3a3a44;color:#ece8e1}
.lse-inspector{flex:1;min-width:0;overflow:auto;max-height:calc(100vh - 148px);display:flex;flex-direction:column;gap:8px;padding:8px}
.lse-status{min-height:18px;padding:6px 12px 8px;color:#a8a39a;font-size:12px}
.lse-status:empty{display:none}
.lse-add{position:relative;display:flex;gap:6px}
.lse-add>.lse-btn{flex:1;min-width:0}
.lse-menu{display:none;position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:2;flex-direction:column;padding:4px;background:#24242b;border:1px solid rgba(255,255,255,.08);border-radius:8px;box-shadow:0 12px 28px rgba(0,0,0,.4)}
.lse-menu-item{display:flex;flex-direction:column;align-items:flex-start;gap:1px;width:100%;text-align:left;padding:7px 8px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.lse-menu-item:hover{background:rgba(255,255,255,.06)}
.lse-menu-item small{color:#a8a39a;font-size:11px}
.lse-more{position:relative}
.lse-more-menu{right:0;left:auto;top:calc(100% + 4px);z-index:5;min-width:132px;width:max-content}
.lse-menu-danger{color:#ff7a7a}
.lse-menu-danger:hover{background:rgba(220,80,70,.16)}
.lse-row{display:flex;align-items:center;width:100%;padding:0 2px;border-radius:4px;background:transparent;position:relative}
.lse-row:hover{background:rgba(255,255,255,.04)}
.lse-row.on{background:rgba(231,177,90,.16)}
.lse-row.drop-in{outline:1px solid #e7b15a}
.lse-row.drop-before::before,.lse-row.drop-after::after{content:"";position:absolute;left:10px;right:8px;height:2px;background:#e7b15a;border-radius:1px}
.lse-row.drop-before::before{top:0}
.lse-row.drop-after::after{bottom:0}
.lse-row.dragging{opacity:.45}
.lse-twist{width:14px;height:18px;flex:0 0 auto;border:0;padding:0;background:transparent;color:#a8a39a;font:10px/18px sans-serif;cursor:pointer}
.lse-twist.spacer{visibility:hidden}
.lse-row-main{flex:1;min-width:0;display:flex;align-items:center;gap:5px;padding:0 2px;min-height:18px;border:0;border-radius:4px;background:transparent;color:inherit;font:12px/18px "Segoe UI",sans-serif;text-align:left;cursor:pointer}
.lse-badge{flex:0 0 auto;width:14px;height:14px;border-radius:3px;display:grid;place-items:center;font-size:9px;font-weight:700;color:#1a1a1a}
.lse-badge.image{background:#8eb7ff}.lse-badge.model{background:#c4b5fd}.lse-badge.roomBox{background:#e7b15a}.lse-badge.fixedRoom{background:#e7b15a}.lse-badge.sheet{background:#e7b15a}.lse-badge.skybox{background:#7ee0d6}.lse-badge.mesh{background:#f0a07a}.lse-badge.light{background:#ffe08a}.lse-badge.text{background:#f3efe6}.lse-badge.post{background:#f3b6c8}.lse-badge.spawn{background:#9ed39a}.lse-badge.scene{background:#d9d6cf}
.lse-text{width:100%;min-height:56px;resize:vertical;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:6px;background:#070709;color:#f7f4ee;caret-color:#f7f4ee;font:13px/1.45 "Segoe UI",sans-serif;white-space:pre-wrap}
.lse-stage{position:fixed;z-index:20;display:none;flex-direction:column;box-sizing:border-box;background:#101014;border:1px solid rgba(255,255,255,.16);border-radius:12px;box-shadow:0 18px 48px rgba(0,0,0,.5), inset 0 0 0 1px rgba(255,255,255,.04);overflow:hidden;color:#ece8e1;font:13px/1.4 "Segoe UI",sans-serif}
.lse-stage *{box-sizing:border-box}
.lse-stage .lse-btn{font:inherit}
.lse-stage-bar{height:40px;flex:0 0 40px;display:flex;align-items:center;gap:8px;padding:0 8px 0 6px;background:#24242b;border-bottom:1px solid rgba(255,255,255,.08);user-select:none}
.lse-stage-bar .lse-title{margin-left:auto;font-size:12px;letter-spacing:.06em}
.lse-stage-body{position:relative;flex:1;min-height:0;background:#0c0c10}
.lse-tools{display:flex;gap:4px}
.lse-tools .lse-btn{padding:4px 10px;border-radius:7px;background:rgba(255,255,255,.04)}
.lse-tools .lse-btn.on{background:#7ee0d6;color:#102422;border-color:transparent}
.lse-row-text{min-width:0;display:flex;flex-direction:row;align-items:baseline;gap:6px}
.lse-row-text b{font-size:12px;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-row-text span{color:#a8a39a;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-empty{padding:8px 4px;color:#a8a39a}
.lse-section{display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid rgba(255,255,255,.12);border-radius:8px;background:#121216}
.lse-kicker{font-size:11px;font-weight:650;letter-spacing:.08em;color:#a8a39a}
.lse-hint{color:#a8a39a;font-size:12px}
.lse-field{display:grid;grid-template-columns:52px minmax(0,1fr);gap:6px;align-items:center}
.lse-field>span{color:#c8c2b8}
.lse input,.lse select{width:100%;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:4px 6px;background-color:#070709;color:#f7f4ee;color-scheme:dark;-webkit-text-fill-color:#f7f4ee;caret-color:#f7f4ee;font:inherit}
.lse input[type="number"]{appearance:textfield;-webkit-appearance:none;background-color:#070709}
.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]),.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):hover,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):focus,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):active,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):valid,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):invalid,.lse select,.lse select:hover,.lse select:focus,.lse select:active{background-color:#070709 !important;color:#f7f4ee !important;-webkit-text-fill-color:#f7f4ee !important;caret-color:#f7f4ee;box-shadow:0 0 0 1000px #070709 inset !important;-webkit-box-shadow:0 0 0 1000px #070709 inset !important}
.lse input:focus,.lse select:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lse input:-webkit-autofill,.lse input:-webkit-autofill:hover,.lse input:-webkit-autofill:focus,.lse input:-webkit-autofill:active,.lse input:autofill{background-color:#070709 !important;color:#f7f4ee !important;-webkit-text-fill-color:#f7f4ee !important;caret-color:#f7f4ee;box-shadow:0 0 0 1000px #070709 inset !important;-webkit-box-shadow:0 0 0 1000px #070709 inset !important;transition:background-color 99999s ease-out 0s}
.lse-vec{display:grid;grid-template-columns:36px repeat(3,minmax(0,1fr));gap:4px;align-items:center}
.lse-vec>span{color:#c8c2b8}
.lse-axis{display:flex;align-items:center;gap:4px}
.lse-axis i{width:12px;font-style:normal;font-size:11px;font-weight:700}
.lse-axis.x i{color:#f0918a}.lse-axis.y i{color:#8ed39a}.lse-axis.z i{color:#8eb7ff}
.lse-seg{display:flex;align-items:center;gap:6px;min-height:30px}
.lse-check{display:flex;align-items:center;gap:8px;color:#c8c2b8}
.lse-check input{width:auto}
.lse-choice{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;text-align:left;padding:10px 12px;border:1px solid rgba(255,255,255,.1);border-radius:8px;background:#101013;color:inherit;font:inherit;cursor:pointer}
.lse-choice:hover{border-color:rgba(231,177,90,.7)}
.lse-choice b{font-weight:650}
.lse-choice small{color:#a8a39a;font-size:12px}
.lse-slot{display:flex;align-items:stretch;gap:8px}
.lse-slot-main{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:6px;border:1px dashed rgba(255,255,255,.2);border-radius:8px;background:#101013;color:inherit;font:inherit;text-align:left;cursor:pointer}
.lse-slot-main:hover,.lse-slot-main:focus{border-color:rgba(231,177,90,.8);outline:none}
.lse-slot-main.has{border-style:solid;border-color:rgba(255,255,255,.12)}
.lse-slot-frame{width:52px;height:52px;flex:0 0 auto;border-radius:6px;display:grid;place-items:center;background:#0c0c10;overflow:hidden;color:#a8a39a;font-size:22px;line-height:1}
.lse-slot-frame img{width:100%;height:100%;object-fit:contain}
.lse-slot-meta{min-width:0;display:flex;flex-direction:column;gap:2px}
.lse-slot-meta b{font-size:13px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-slot-meta small{color:#a8a39a;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-slot-clear{align-self:center;flex:0 0 auto;width:28px;height:28px;padding:0}
.lse-slot-trust{align-self:center;flex:0 0 auto;padding:4px 8px}
.lse-facing{display:flex;flex-direction:column;gap:6px}
.lse-map{display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid rgba(255,255,255,.08);border-radius:8px}
.lse-param{display:grid;grid-template-columns:minmax(52px,.7fr) minmax(64px,.8fr) minmax(0,1.6fr);gap:8px;align-items:center}
.lse-param-alias,.lse-param-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lse-param-alias{font-weight:650}
.lse-param-name{color:#a8a39a;font:12px/1.3 ui-monospace,Consolas,monospace}
.lse-param-ctrl{min-width:0;display:flex;align-items:center;gap:8px}
.lse-param-ctrl>*{min-width:0;flex:1}
.lse-param .lse-slot-frame{width:36px;height:36px;font-size:18px}
.lse-param .lse-slot-main{padding:4px}
.lse-param .lse-facing{gap:6px}
.lse-num{display:grid;grid-template-columns:88px minmax(0,1fr);gap:8px;align-items:center}
.lse-num input[type=range]{padding:0}
.lse-map-head{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}
.lse-code{width:100%;min-height:220px;resize:vertical;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:8px;background:#070709;color:#f7f4ee;caret-color:#f7f4ee;font:12px/1.45 ui-monospace,Consolas,monospace;white-space:pre;overflow:auto}
.lse-code:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lse-code-sample{margin:0;padding:8px;border-radius:7px;background:#070709;color:#d9d3c7;font:12px/1.45 ui-monospace,Consolas,monospace;white-space:pre-wrap;overflow:auto}
.lse-locked .lse-inspector input,.lse-locked .lse-inspector select,.lse-locked .lse-inspector textarea,.lse-locked .lse-inspector .lse-btn,.lse-locked .lse-inspector .lse-slot-main,.lse-locked .lse-inspector .lse-choice,.lse-locked .lse-inspector .lse-check{opacity:.48;color:#9a958c;-webkit-text-fill-color:#9a958c;cursor:not-allowed}
.lse-locked .lse-inspector .lse-keep,.lse-locked .lse-inspector .lse-keep *{opacity:1;color:inherit;-webkit-text-fill-color:inherit;cursor:pointer}
.lse-locked .lse-add>.lse-btn-primary{opacity:.48;cursor:not-allowed}
.lse-locked .lse-row .lse-btn-danger{opacity:.48}
.lse-lib{position:fixed;z-index:100001;display:none;flex-direction:column;width:min(460px,calc(100vw - 24px));height:min(640px,calc(100vh - 24px));box-sizing:border-box;background:#16161a;color:#ece8e1;border:1px solid rgba(255,255,255,.08);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.35);font:13px/1.4 "Segoe UI",sans-serif;overflow:hidden}
.lse-lib *{box-sizing:border-box}
.lse-lib input,.lse-lib select,.lse-lib textarea{width:100%;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:6px 8px;background-color:#070709;color:#f7f4ee;color-scheme:dark;-webkit-text-fill-color:#f7f4ee;caret-color:#f7f4ee;font:inherit}
.lse-lib input:not([type="checkbox"]):not([type="color"]):not([type="range"]),.lse-lib input:not([type="checkbox"]):not([type="color"]):not([type="range"]):hover,.lse-lib input:not([type="checkbox"]):not([type="color"]):not([type="range"]):focus,.lse-lib select,.lse-lib select:hover,.lse-lib select:focus,.lse-lib textarea,.lse-lib textarea:hover,.lse-lib textarea:focus{background-color:#070709 !important;color:#f7f4ee !important;-webkit-text-fill-color:#f7f4ee !important;caret-color:#f7f4ee;box-shadow:0 0 0 1000px #070709 inset !important;-webkit-box-shadow:0 0 0 1000px #070709 inset !important}
.lse-lib input:focus,.lse-lib select:focus,.lse-lib textarea:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lse-lib.on{display:flex}
.lse-lib-bar{height:40px;flex:0 0 40px;display:flex;align-items:center;gap:6px;padding:0 8px;background:#1d1d22;border-bottom:1px solid rgba(255,255,255,.06);cursor:grab;user-select:none;touch-action:none}
.lse-lib-bar:active{cursor:grabbing}
.lse-lib-tabs{display:flex;gap:4px}
.lse-lib-tabs .lse-btn{padding:4px 8px}
.lse-lib-tabs .lse-btn.on{background:#7ee0d6;color:#102422;border-color:transparent}
.lse-lib-title{margin-left:auto;font-size:12px;letter-spacing:.06em;color:#a8a39a}
.lse-win-x{flex:0 0 auto;width:24px;height:24px;padding:0;margin-left:6px;display:flex;align-items:center;justify-content:center;font-size:15px;line-height:1}
.lse-book{width:min(560px,calc(100vw - 24px));height:min(560px,calc(100vh - 24px))}
.lse-win-x:hover{background:#4a2b30;border-color:#8c4a52;color:#ffd9dd}
.lse-lib-body{flex:1;min-height:0;overflow:auto;padding:10px;display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px;align-content:start}
.lse-lib-body.lse-book-body{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;align-content:start}
.lse-book-body .lse-section{min-width:0}
.lse-book-body .lse-btn{white-space:nowrap}
.lse-book-body .lse-source .lse-btn{flex:1 1 0;min-width:0}
.lse-lib-card{display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid rgba(255,255,255,.08);border-radius:8px;background:#101013;min-width:0;cursor:pointer}
.lse-lib-card.on{border-color:#e7b15a;box-shadow:0 0 0 1px rgba(231,177,90,.45)}
.lse-lib-add{border-style:dashed;border-color:rgba(255,255,255,.28);background:transparent}
.lse-lib-add:hover{border-color:rgba(126,224,214,.7)}
.lse-lib-add .lse-lib-frame{background:transparent;color:#c8c2b8;font-size:32px;line-height:1}
.lse-lib-kinds{display:flex;flex-direction:column;gap:6px}
.lse-lib-detail{flex:0 0 auto;max-height:46%;overflow:auto;padding:10px;border-top:1px solid rgba(255,255,255,.06);display:flex;flex-direction:column;gap:8px}
.lse-lib-actions{display:flex;gap:6px;align-items:center;min-height:30px}
.lse-lib-drop{margin-left:auto}
.lse-lib-frame{height:84px;border-radius:6px;display:grid;place-items:center;background:#0c0c10;overflow:hidden;color:#a8a39a;font-size:12px}
.lse-lib-frame img{width:100%;height:100%;object-fit:contain}
.lse-lib-frame pre{margin:0;padding:6px;width:100%;height:100%;overflow:hidden;color:#d9d3c7;font:10px/1.35 ui-monospace,Consolas,monospace;white-space:pre-wrap}
.lse-lib-card b{font-size:12px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-lib-card small{color:#a8a39a;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-lib-empty{grid-column:1/-1;color:#a8a39a;padding:12px 4px}
.lse-resize{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;z-index:4;touch-action:none}
.lse-resize::after{content:"";position:absolute;right:4px;bottom:4px;width:8px;height:8px;border-right:2px solid rgba(255,255,255,.38);border-bottom:2px solid rgba(255,255,255,.38)}
.lse-source{display:flex;gap:6px}
.lse-source .lse-btn{flex:1}
.lse-source .lse-btn.on{background:#7ee0d6;color:#102422;border-color:transparent}
.lse-name-row{display:flex;gap:6px;align-items:center;min-width:0}
.lse-name-row input{flex:1;min-width:0}
.lse-fav-btn{flex:0 0 auto;padding:4px 8px;white-space:nowrap}
.lse-fav-btn:disabled{opacity:.5;cursor:default}
.lse-fav{width:min(640px,calc(100vw - 24px))}
.lse-fav-title{font-size:12px;font-weight:650;letter-spacing:.06em;color:#c8c2b8;margin-right:auto}
.lse-fav-note{padding:6px 10px;color:#a8a39a;font-size:11px;border-bottom:1px solid rgba(255,255,255,.06)}
.lse-fav-body{flex:1;min-height:0;display:flex}
.lse-fav-list{width:176px;flex:0 0 176px;overflow:auto;padding:8px;display:flex;flex-direction:column;gap:6px;border-right:1px solid rgba(255,255,255,.06)}
.lse-fav-dirty{color:#e7b15a !important}
.lse-fav-tools{display:flex;gap:6px;flex-wrap:wrap}
.lse-fav-tools .lse-btn{flex:1;padding:4px 6px}
.lse-fav-detail .lse-lib-actions{flex-wrap:wrap}
.lse-fav-list.drop{background:rgba(231,177,90,.06)}
.lse-fav-folder{display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:6px;cursor:pointer;user-select:none;min-width:0}
.lse-fav-folder:hover{background:rgba(255,255,255,.05)}
.lse-fav-folder.drop{background:rgba(231,177,90,.18);box-shadow:inset 0 0 0 1px rgba(231,177,90,.6)}
.lse-fav-folder b{flex:1;min-width:0;font-size:12px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-fav-folder small{color:#a8a39a;font-size:11px}
.lse-fav-twist{width:10px;color:#a8a39a;font-size:10px}
.lse-fav-folder-tools{display:none;gap:2px}
.lse-fav-folder:hover .lse-fav-folder-tools{display:flex}
.lse-fav-folder-tools .lse-btn{padding:0 5px;min-width:0;line-height:18px}
.lse-fav-detail{flex:1;min-width:0;overflow:auto;padding:8px;display:flex;flex-direction:column;gap:8px}
.lse-fav-detail .lse-field{display:grid;grid-template-columns:52px minmax(0,1fr);gap:6px;align-items:center}
.lse-fav-top{display:flex;gap:8px;align-items:stretch}
.lse-fav-thumb{width:96px;flex:0 0 96px;cursor:zoom-in}
.lse-fav-thumb img,.lse-fav-card-preview img{width:100%;height:100%;object-fit:cover;display:block}
.lse-fav-card-preview{height:72px;border-radius:6px;overflow:hidden;background:#0c0c10}
.lse-fav-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;justify-content:center}
.lse-fav-info small{color:#a8a39a;font-size:11px}
.lse-fav-text{padding:4px;font-size:13px;white-space:pre-wrap;overflow:hidden;max-height:100%}
.lse-fav-tree{display:flex;flex-direction:column;gap:2px}
.lse-fav-node.on{background:rgba(231,177,90,.16)}
.lse-fav-inspector{display:flex;flex-direction:column;gap:8px}
.lse-fav-zoom{position:fixed;inset:0;z-index:105000;display:grid;place-items:center;background:rgba(0,0,0,.7);cursor:zoom-out}
.lse-fav-zoom-frame{width:min(80vw,900px);height:min(80vh,700px);background:#0c0c10;font-size:20px}
`;

export function ensureStyle(): void {
    if (document.getElementById("lian-scene-editor-style")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-editor-style";
    style.textContent = STYLE;
    document.head.appendChild(style);
}
