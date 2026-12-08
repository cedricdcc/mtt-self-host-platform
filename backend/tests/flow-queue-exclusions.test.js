// backend/tests/flow-queue-exclusions.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const testDbPath = path.join(__dirname, 'test_flow_queue_exclusions.db');
process.env.SQLITE_DB_PATH = testDbPath;

if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}

const { getDatabase } = require('../src/db/database');
const { initializeDatabase } = require('../src/services/dbInit.service');
const flowService = require('../src/services/flow.service');

async function run() {
  console.log("Running flow queue exclusion tests...");
  initializeDatabase();
  const db = getDatabase();

  try {
    // Users
    db.prepare("INSERT INTO users (id, username, reputation) VALUES (1, 'creator_user', 10)").run();
    db.prepare("INSERT INTO users (id, username, reputation) VALUES (2, 'reviewer_user', 10)").run();
    db.prepare("INSERT INTO users (id, username, reputation) VALUES (3, 'editor_user', 10)").run();

    // Term 1 (LSST-like) with 2 translatable fields
    db.prepare("INSERT INTO terms (id, uri) VALUES (10, 'http://vocab.nerc.ac.uk/collection/P02/current/LSST/')").run();
    db.prepare(
      "INSERT INTO term_fields (id, term_id, field_uri, original_value, field_roles) VALUES (100, 10, 'http://www.w3.org/2004/02/skos/core#prefLabel', 'Land surface temperature', '[\"label\",\"translatable\"]')"
    ).run();
    db.prepare(
      "INSERT INTO term_fields (id, term_id, field_uri, original_value, field_roles) VALUES (101, 10, 'http://www.w3.org/2004/02/skos/core#definition', 'Parameters relating to land surface temperature', '[\"reference\",\"translatable\"]')"
    ).run();

    // --- Test 1: getRandomUntranslated must NOT return fields with 'discussion' or 'rejected' translations ---
    // Field 100 has a 'discussion' translation in 'nl'
    db.prepare(
      "INSERT INTO translations (id, term_field_id, language, value, status, created_by_id, modified_by_id, created_at) VALUES (1001, 100, 'nl', 'Landsoppervlaktetemperatuur', 'discussion', 1, 2, datetime('now', '-5 days'))"
    ).run();
    // Field 101 has a 'rejected' translation in 'nl'
    db.prepare(
      "INSERT INTO translations (id, term_field_id, language, value, status, created_by_id, rejection_reason, created_at) VALUES (1002, 101, 'nl', 'Slechte vertaling', 'rejected', 1, 'Needs work', datetime('now', '-2 days'))"
    ).run();

    const untranslatedNl = flowService.getRandomUntranslated(3, 'nl');
    assert.strictEqual(
      untranslatedNl,
      null,
      `Expected null when all nl fields are in 'discussion' or 'rejected', got field ${untranslatedNl?.term_field_id}`
    );

    const nextTaskUser3 = flowService.getNextTask(3, 'nl');
    assert.strictEqual(
      nextTaskUser3.type,
      'none',
      `User 3 should not be offered a 'discussion' or 'rejected' term as a new translation (got ${nextTaskUser3.type})`
    );

    // Also test getRandomUntranslated without language filter (both main query & partialQuery fallback)
    // Add existing translations in all 6 default languages across statuses including discussion/rejected on field 100
    for (const [idx, lang] of ['fr', 'de', 'es', 'it', 'pt'].entries()) {
      db.prepare(
        "INSERT INTO translations (id, term_field_id, language, value, status, created_by_id) VALUES (?, 100, ?, 'Val', 'approved', 1)"
      ).run(1100 + idx, lang);
      db.prepare(
        "INSERT INTO translations (id, term_field_id, language, value, status, created_by_id) VALUES (?, 101, ?, 'Val', 'approved', 1)"
      ).run(1200 + idx, lang);
    }
    const untranslatedAnyLang = flowService.getRandomUntranslated(3, null);
    assert.strictEqual(
      untranslatedAnyLang,
      null,
      `Expected null when all 6 languages have translations (including discussion/rejected), got field ${untranslatedAnyLang?.term_field_id}`
    );

    // --- Test 2: getPendingReviews must exclude translations where modified_by_id = userId ---
    // Simulate translation 1001 moved to 'review' after user 3 modified user 1's translation
    db.prepare(
      "UPDATE translations SET status = 'review', value = 'Landoppervlaktetemperatuur', modified_by_id = 3 WHERE id = 1001"
    ).run();

    const reviewForEditor = flowService.getPendingReviews(3, 'nl');
    assert.strictEqual(
      reviewForEditor,
      null,
      "User who modified a translation (modified_by_id = 3) must NOT be served that translation for review"
    );

    const reviewForCreator = flowService.getPendingReviews(1, 'nl');
    assert.strictEqual(
      reviewForCreator,
      null,
      "User who created a translation (created_by_id = 1) must NOT be served that translation for review"
    );

    const reviewForIndependentReviewer = flowService.getPendingReviews(2, 'nl');
    assert.ok(
      reviewForIndependentReviewer,
      "An independent reviewer (user 2) SHOULD be served translation 1001 for review"
    );
    assert.strictEqual(reviewForIndependentReviewer.translation_id, 1001);

    // Also ensure NULL created_by_id + NULL modified_by_id translations remain reviewable
    db.prepare("INSERT INTO terms (id, uri) VALUES (11, 'http://example.com/term/imported')").run();
    db.prepare(
      "INSERT INTO term_fields (id, term_id, field_uri, original_value, field_roles) VALUES (102, 11, 'http://www.w3.org/2004/02/skos/core#prefLabel', 'Imported term', '[\"label\",\"translatable\"]')"
    ).run();
    db.prepare(
      "INSERT INTO translations (id, term_field_id, language, value, status, created_by_id, modified_by_id, created_at) VALUES (1003, 102, 'nl', 'Geïmporteerde term', 'review', NULL, NULL, datetime('now'))"
    ).run();

    const reviewImportedForUser3 = flowService.getPendingReviews(3, 'nl');
    assert.ok(
      reviewImportedForUser3,
      "Review translation with NULL created_by_id and NULL modified_by_id should be reviewable"
    );
    assert.strictEqual(reviewImportedForUser3.translation_id, 1003);

    // --- Test 3: getRejectedTranslations & getTranslationTask use COALESCE(modified_by_id, created_by_id) ---
    // Translation 1002 is rejected with created_by_id = 1, modified_by_id = NULL -> user 1 gets rework
    const reworkForCreator = flowService.getRejectedTranslations(1, 'nl');
    assert.ok(reworkForCreator);
    assert.strictEqual(reworkForCreator.translation_id, 1002);

    // Now set modified_by_id = 3 on rejected translation 1002 -> user 3 gets rework, user 1 does not
    db.prepare("UPDATE translations SET modified_by_id = 3 WHERE id = 1002").run();
    const reworkAfterEditForCreator = flowService.getRejectedTranslations(1, 'nl');
    assert.strictEqual(
      reworkAfterEditForCreator,
      null,
      "Original creator should not receive rework when another user is the latest author (modified_by_id)"
    );
    const reworkAfterEditForEditor = flowService.getRejectedTranslations(3, 'nl');
    assert.ok(reworkAfterEditForEditor, "Latest editor (modified_by_id) should receive rework task");
    assert.strictEqual(reworkAfterEditForEditor.translation_id, 1002);

    const taskByIdForEditor = flowService.getTranslationTask(1002, 3);
    assert.strictEqual(
      taskByIdForEditor.type,
      'rework',
      "getTranslationTask should return 'rework' for the latest editor (modified_by_id)"
    );

    console.log("✓ All flow queue exclusion tests passed!");
  } finally {
    db.close();
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  }
}

run().catch((err) => {
  console.error("Test Failed:", err);
  process.exit(1);
});
