CREATE TABLE split_bill (
 trip uuid REFERENCES split_trip, id uuid, original uuid, label text NOT NULL,
 total bigint NOT NULL CHECK(total>0), method text NOT NULL, voided boolean DEFAULT false NOT NULL,
 PRIMARY KEY(trip,id), FOREIGN KEY(trip,original) REFERENCES split_bill
);
CREATE TABLE split_payment (
 trip uuid, bill uuid, member uuid, amount bigint NOT NULL CHECK(amount>0),
 UNIQUE NULLS NOT DISTINCT(trip,bill,member),
 FOREIGN KEY(trip,bill) REFERENCES split_bill, FOREIGN KEY(trip,member) REFERENCES split_member,
 CHECK(trip IS NOT NULL AND bill IS NOT NULL)
);
CREATE TABLE split_share (
 trip uuid, bill uuid, member uuid, amount bigint NOT NULL CHECK(amount>=0),
 PRIMARY KEY(trip,bill,member),
 FOREIGN KEY(trip,bill) REFERENCES split_bill, FOREIGN KEY(trip,member) REFERENCES split_member
);
CREATE TABLE split_collection (
 trip uuid REFERENCES split_trip, id uuid, label text NOT NULL, closed boolean DEFAULT false NOT NULL,
 PRIMARY KEY(trip,id)
);
CREATE TABLE split_target (
 trip uuid, collection uuid, member uuid, amount bigint NOT NULL CHECK(amount>0),
 PRIMARY KEY(trip,collection,member),
 FOREIGN KEY(trip,collection) REFERENCES split_collection, FOREIGN KEY(trip,member) REFERENCES split_member
);
CREATE TABLE split_transfer (
 trip uuid REFERENCES split_trip, id uuid, sender uuid, recipient uuid, collection uuid,
 amount bigint NOT NULL CHECK(amount>0), state text NOT NULL CHECK(state IN ('pending','confirmed','disputed','cancelled')),
 PRIMARY KEY(trip,id), FOREIGN KEY(trip,sender) REFERENCES split_member, FOREIGN KEY(trip,recipient) REFERENCES split_member,
 FOREIGN KEY(trip,collection,sender) REFERENCES split_target,
 CHECK(sender IS DISTINCT FROM recipient AND (recipient IS NULL)=(collection IS NOT NULL)),
 CHECK((sender IS NOT NULL AND recipient IS NOT NULL) OR state='confirmed')
);
CREATE INDEX transfer_state ON split_transfer(trip,state);
CREATE INDEX contribution_member ON split_transfer(trip,collection,sender) WHERE collection IS NOT NULL;
