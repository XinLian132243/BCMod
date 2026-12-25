let nearRange = 1.5; // @param 靠近半径 [0.2, 8]
let menuLabels = ["查看", "打开计数", ""]; // @param 菜单 [3]
let title = "计数"; // @param 标题
let iconUrl = "https://i.imgur.com/example.png"; // @param 图标网址

function menuItems() {
    return menuLabels.map((label, entry) => ({ label, entry }));
}

function onNear() {
    LSUi.toast(title);
}

function onClick() {
    LSUi.show(uiTree());
}

function onMenu(entry) {
    if (entry === 1) LSUi.show(uiTree());
    else LSUi.toast(menuLabels[entry] || title);
}

function savedCount() {
    const value = LSPlayer.getData("count");
    return typeof value === "number" ? value : 0;
}

function uiTree() {
    const me = LSCharacter.self();
    return {
        type: "panel",
        key: "count",
        x: 0.08, y: 0.12, w: 0.42, h: 0.48,
        title: title,
        children: [
            { type: "row", gap: 10, place: "center", children: [
                { type: "image", url: iconUrl, wide: 72, high: 72, fit: "cover" },
                { type: "col", gap: 8, children: [
                    { type: "text", text: me ? me.name : "客人" },
                    { type: "text", id: "num", text: "当前 " + savedCount() },
                    { type: "row", gap: 8, wrap: true, children: [
                        { type: "button", id: "minus", label: "减一" },
                        { type: "button", id: "plus", label: "加一" },
                        { type: "button", id: "leave", label: "离开" }
                    ]}
                ]}
            ]}
        ]
    };
}

function onUi(id) {
    if (id === "leave" || id === "close") {
        LSUi.close("count");
        return;
    }
    if (id !== "plus" && id !== "minus") return;
    LSPlayer.setData("count", savedCount() + (id === "plus" ? 1 : -1));
}
