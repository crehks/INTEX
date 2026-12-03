-- App query: every version of one item, newest first, with who made and who published it.
SELECT cv.version_id, cv.version_no, cv.title, cv.body, cv.status, cv.created_at,
       cu.display_name AS created_by_name, cv.published_at, pu.display_name AS published_by_name
FROM content_version cv
JOIN app_user cu ON cu.user_id = cv.created_by
LEFT JOIN app_user pu ON pu.user_id = cv.published_by
WHERE cv.content_id = $1
ORDER BY cv.version_no DESC;
