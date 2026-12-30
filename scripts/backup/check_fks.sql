-- Used by `restore --tables`: fail if any foreign key into or out of the restored
-- tables has rows that point at nothing (MATCH SIMPLE: rows with a NULL key are fine).
CREATE FUNCTION pg_temp.sifr_check_fks(tbls regclass[]) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  fk record; cond text; nulls text; bad bigint; problems text := '';
BEGIN
  FOR fk IN
    SELECT c.conname, c.conrelid::regclass AS child, c.confrelid::regclass AS parent, c.conkey, c.confkey
    FROM pg_constraint c
    WHERE c.contype = 'f' AND (c.conrelid = ANY (tbls) OR c.confrelid = ANY (tbls))
  LOOP
    SELECT string_agg(format('p.%I = ch.%I', pa.attname, ca.attname), ' AND '),
           string_agg(format('ch.%I IS NOT NULL', ca.attname), ' AND ')
      INTO cond, nulls
    FROM unnest(fk.conkey, fk.confkey) AS k(ck, pk)
    JOIN pg_attribute ca ON ca.attrelid = fk.child AND ca.attnum = k.ck
    JOIN pg_attribute pa ON pa.attrelid = fk.parent AND pa.attnum = k.pk;
    EXECUTE format('SELECT count(*) FROM %s ch WHERE %s AND NOT EXISTS (SELECT 1 FROM %s p WHERE %s)',
                   fk.child, nulls, fk.parent, cond) INTO bad;
    IF bad > 0 THEN
      problems := problems || format(E'\n  %s rows in %s point at missing rows in %s (%s)', bad, fk.child, fk.parent, fk.conname);
    END IF;
  END LOOP;
  IF problems <> '' THEN
    RAISE EXCEPTION 'Restore undone, it would leave broken links:%', problems
      USING HINT = 'Add the tables named above to --tables, so they go back to the same moment.';
  END IF;
END $$;
