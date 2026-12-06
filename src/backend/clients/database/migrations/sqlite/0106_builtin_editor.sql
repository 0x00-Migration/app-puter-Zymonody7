-- Seed the built-in self-hosted Text Editor app on local /builtin/editor.
INSERT OR IGNORE INTO `apps` (
    `uid`,
    `owner_user_id`,
    `icon`,
    `name`,
    `title`,
    `description`,
    `godmode`,
    `maximize_on_start`,
    `index_url`,
    `approved_for_listing`,
    `approved_for_opening_items`,
    `approved_for_incentive_program`,
    `timestamp`,
    `tags`
) VALUES (
    'app-838dfbc4-bf8b-48c2-b47b-c4adc77fab58',
    1,
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCIgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0Ij48cmVjdCB4PSI4IiB5PSI0IiB3aWR0aD0iNDgiIGhlaWdodD0iNTYiIHJ4PSI4IiBmaWxsPSIjMjU2M2ViIi8+PHJlY3QgeD0iMTYiIHk9IjE2IiB3aWR0aD0iMzIiIGhlaWdodD0iNCIgcng9IjIiIGZpbGw9IiNmZmYiLz48cmVjdCB4PSIxNiIgeT0iMjYiIHdpZHRoPSIzMiIgaGVpZ2h0PSI0IiByeD0iMiIgZmlsbD0iI2ZmZiIvPjxyZWN0IHg9IjE2IiB5PSIzNiIgd2lkdGg9IjIyIiBoZWlnaHQ9IjQiIHJ4PSIyIiBmaWxsPSIjZmZmIi8+PHJlY3QgeD0iMTYiIHk9IjQ2IiB3aWR0aD0iMjgiIGhlaWdodD0iNCIgcng9IjIiIGZpbGw9IiM5M2M1ZmQiLz48L3N2Zz4=',
    'editor',
    'Text Editor',
    'Built-in text and code editor for Puter.',
    1,
    0,
    'https://builtins.namespaces.puter.com/editor',
    1,
    1,
    0,
    '2026-01-01 00:00:00',
    'productivity'
);

UPDATE `apps`
   SET `index_url` = 'https://builtins.namespaces.puter.com/editor',
       `godmode` = 1,
       `approved_for_listing` = 1,
       `approved_for_opening_items` = 1,
       `title` = 'Text Editor'
 WHERE `uid` = 'app-838dfbc4-bf8b-48c2-b47b-c4adc77fab58' OR `name` = 'editor';
