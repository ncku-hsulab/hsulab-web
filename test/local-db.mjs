/**
 * Port of the disposable website database that fixture writes are restricted to: the container
 * `mise run ci` starts on a free port (it exports WEBSITE_TEST_DB_PORT), else the dev compose DB.
 */
export const testDbPort = process.env.WEBSITE_TEST_DB_PORT || "55433";
