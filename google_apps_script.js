/**
 * ==========================================
 * 栄養バランス診断アプリ用 Google Apps Script
 * ==========================================
 * 
 * 設定手順:
 * 1. スプレッドシートの「拡張機能」>「Apps Script」を開く。
 * 2. このコードをすべてコピーして貼り付ける。
 * 3. 「デプロイ」>「新しいデプロイ」を選択。
 * 4. 種類: 「ウェブアプリ」
 * 5. アクセスできるユーザー: 「全員」 (Anyone) ※重要
 * 6. デプロイして発行されたURLをコピーし、アプリ開発者に伝えるか、constants.ts に設定する。
 */

function doPost(e) {
  // 同時アクセス時の排他制御（データの衝突を防ぐ）
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000); // 最大30秒待機
  } catch (e) {
    return ContentService.createTextOutput(JSON.stringify({result: "error", error: "Server Busy"}));
  }

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var params = e.parameter;
    var type = params.type || 'diagnosis'; // 指定がなければ診断結果として処理

    var sheetName = "";
    var rowData = [];

    // 日時を日本時間でフォーマット
    var timestamp = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy/MM/dd HH:mm:ss");

    if (type === 'consultation') {
      // --- 個別相談フォームの処理 ---
      sheetName = "個別相談フォーム回答";
      
      var sheet = getOrCreateSheet(ss, sheetName, [
        "受付日時", 
        "氏名", "年齢", "性別", "メールアドレス", "居住形態", 
        "食事回数", "外食頻度", "既往歴", "気になる症状", "運動習慣", 
        "相談目的", "相談経験", "相談内容詳細"
      ]);

      rowData = [
        timestamp,
        params.name,
        params.age,
        params.gender,
        params.email,
        params.livingSituation,
        params.mealCount,
        params.eatingOutFrequency,
        params.medicalHistory,
        params.symptoms,
        params.exerciseHabits,
        params.consultationPurpose,
        params.consultationExperience,
        params.content
      ];
      
      sheet.appendRow(rowData);

    } else {
      // --- 診断結果の処理 ---
      sheetName = "診断結果ログ";
      
      var sheet = getOrCreateSheet(ss, sheetName, [
        "診断日時", 
        "Q1:規則性(スコア)", "Q1:回答",
        "Q2:バランス(スコア)", "Q2:回答",
        "Q3:野菜(スコア)", "Q3:回答",
        "Q4:たんぱく質(スコア)", "Q4:回答",
        "Q5:腹八分目(スコア)", "Q5:回答",
        "フリーコメント"
      ]);

      rowData = [
        timestamp,
        params.Q1_score, params.Q1_answer,
        params.Q2_score, params.Q2_answer,
        params.Q3_score, params.Q3_answer,
        params.Q4_score, params.Q4_answer,
        params.Q5_score, params.Q5_answer,
        params.free_comment
      ];

      sheet.appendRow(rowData);
      
      // ★追加機能: 全体集計シートの更新
      // データの追加後に必ずダッシュボードの更新チェックを行う
      updateDashboard(ss);
    }

    // 成功レスポンス
    return ContentService.createTextOutput(JSON.stringify({result: "success"}))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (e) {
    // エラーレスポンス
    return ContentService.createTextOutput(JSON.stringify({result: "error", error: e.toString()}))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    // ロック解除
    lock.releaseLock();
  }
}

/**
 * シートを取得、なければ作成してヘッダーを設定するヘルパー関数
 */
function getOrCreateSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    // ヘッダー行を追加
    sheet.appendRow(headers);
    // 1行目を固定
    sheet.setFrozenRows(1);
    // デザイン調整
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight("bold")
      .setBackground("#f3f4f6")
      .setBorder(true, true, true, true, true, true);
  }
  return sheet;
}

/**
 * 全体の平均スコアを集計するシートを管理する関数
 * (グラフ作成機能は削除し、表の更新のみを行います)
 */
function updateDashboard(ss) {
  var dashName = "全体集計・分析";
  var dashSheet = ss.getSheetByName(dashName);
  
  // シートがなければ作成
  if (!dashSheet) {
    dashSheet = ss.insertSheet(dashName, 0); // 1番左に追加
    
    // タイトルと説明
    dashSheet.getRange("A1").setValue("全体の栄養バランス平均スコア");
    dashSheet.getRange("A1").setFontWeight("bold").setFontSize(14);
    
    // データテーブルのヘッダー
    dashSheet.getRange("A3").setValue("項目");
    dashSheet.getRange("B3").setValue("平均スコア (5点満点)");
    dashSheet.getRange("A3:B3").setBackground("#dcfce7").setFontWeight("bold");
    
    // 項目のセット
    var items = ["規則性", "栄養バランス", "野菜摂取", "たんぱく質", "腹八分目"];
    for (var i = 0; i < items.length; i++) {
      dashSheet.getRange(4 + i, 1).setValue(items[i]);
    }
  }

  // --- 数式の更新（シートが既に存在していても、念のため数式を再適用する） ---
  
  // 診断結果ログの構成: A=日時, B=Q1スコア, D=Q2スコア, F=Q3スコア, H=Q4スコア, J=Q5スコア
  // IFERRORを使って、データがない場合のエラーを防ぐ
  dashSheet.getRange("B4").setFormula("=IFERROR(AVERAGE('診断結果ログ'!B2:B), 0)"); // 規則性
  dashSheet.getRange("B5").setFormula("=IFERROR(AVERAGE('診断結果ログ'!D2:D), 0)"); // バランス
  dashSheet.getRange("B6").setFormula("=IFERROR(AVERAGE('診断結果ログ'!F2:F), 0)"); // 野菜
  dashSheet.getRange("B7").setFormula("=IFERROR(AVERAGE('診断結果ログ'!H2:H), 0)"); // たんぱく質
  dashSheet.getRange("B8").setFormula("=IFERROR(AVERAGE('診断結果ログ'!J2:J), 0)"); // 腹八分目

  // 書式設定（小数点第1位まで）
  dashSheet.getRange("B4:B8").setNumberFormat("0.0");
  
  // 罫線
  dashSheet.getRange("A3:B8").setBorder(true, true, true, true, true, true);
}