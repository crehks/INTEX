-- Serialize admin changes to the three homepage positions.
SELECT pg_advisory_xact_lock(20261203, 1);
