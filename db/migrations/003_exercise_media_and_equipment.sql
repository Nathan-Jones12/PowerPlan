-- Exercise demo frames and extra equipment found in the Free Exercise DB seed.

-- Free Exercise DB ships a start and end frame per exercise; the detail page alternates them.
ALTER TABLE exercises ADD COLUMN image_urls TEXT[] NOT NULL DEFAULT '{}';

-- Equipment the user can tick in the questionnaire vs internal tags.
-- 'specialty' marks gear we don't offer as a checkbox (sleds, suspension straps, plyo boxes,
-- dip belts...). Those exercises can be browsed but never pass the forMe filter.
ALTER TABLE equipment ADD COLUMN selectable BOOLEAN NOT NULL DEFAULT true;

INSERT INTO equipment (name) VALUES ('dip bars'), ('medicine ball'), ('stability ball'), ('foam roller');
INSERT INTO equipment (name, selectable) VALUES ('specialty', false);
