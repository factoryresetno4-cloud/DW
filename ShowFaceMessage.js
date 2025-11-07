/*:
 * @target MZ
 * @plugindesc 顔グラ付きメッセージを翻訳対応・キュー処理＋直接メッセージにも対応した演出表示プラグイン
 * @author あなた
 *
 * @command ShowFaceMessage
 * @text 顔グラメッセージ表示（キュー）
 * @desc 翻訳キー or 直接テキストで顔グラメッセージを演出キューに追加
 *
 * @arg FaceName
 * @type file
 * @dir img/faces
 * @text 顔グラフィック
 * @desc 表示する顔グラのファイル名（拡張子なし） 空欄で顔なし
 *
 * @arg FaceIndex
 * @type number
 * @min 0
 * @max 7
 * @default 0
 * @text 顔グラインデックス
 *
 * @arg LangKey
 * @type string
 * @text 翻訳キー（省略可）
 * @desc lang.json に記載されたキー名（RawTextが空のときに使用）
 *
 * @arg RawText
 * @type multiline_string
 * @text メッセージテキスト（直接指定）
 * @desc 直接メッセージを表示する場合に記入（こちらが優先されます）
 *
 * @arg Position
 * @type select
 * @option 上 @value 0
 * @option 中央 @value 1
 * @option 下 @value 2
 * @default 2
 * @text 表示位置
 * @desc メッセージウィンドウの表示位置
 */

(() => {

const pluginName = "ShowFaceMessage";

const messageQueue = [];
let isProcessingMessage = false;

PluginManager.registerCommand(pluginName, "ShowFaceMessage", function(args) {
    const face = args.FaceName || "";
    const index = Number(args.FaceIndex || 0);
    const key = args.LangKey || "";
    const raw = args.RawText || "";
    const pos = Number(args.Position || 2);

    const text = raw && raw.length > 0 ? raw : getLangText(key);
    const wrappedText = wrapMessageText(text, 36); 

    const scene = SceneManager._scene;
    if (scene?.addLog) {
        scene.addLog(text, face, index, pos);
    } else {
        messageQueue.push({ face, index, key, raw, pos });
    }
});

function processNextMessage() {
    if (isProcessingMessage || $gameMessage.isBusy()) return;
    if (messageQueue.length === 0) return;

    const msg = messageQueue.shift();
    isProcessingMessage = true;

    const text = msg.raw && msg.raw.length > 0 ? msg.raw : getLangText(msg.key);

    if (msg.face) {
        $gameMessage.setFaceImage(msg.face, msg.index);
    } else {
        $gameMessage.setFaceImage("", 0);
    }
    $gameMessage.setPositionType(msg.pos);
    $gameMessage.add(text);

    const wait = () => {
        if ($gameMessage.isBusy()) {
            setTimeout(wait, 30);
        } else {
            isProcessingMessage = false;
        }
    };
    wait();
}

function wrapMessageText(text, maxWidth) {
    let line = "";
    let result = "";
    let width = 0;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const isFull = char.charCodeAt(0) > 255;
        width += isFull ? 2 : 1;
        line += char;
        if (width >= maxWidth || char === '\n') {
            result += line + (char !== '\n' ? "\n" : "");
            line = "";
            width = 0;
        }
    }
    result += line;
    return result;
}

const alias_updateMain = Scene_Map.prototype.updateMain;
Scene_Map.prototype.updateMain = function() {
    alias_updateMain.call(this);
    processNextMessage();
};

})();
