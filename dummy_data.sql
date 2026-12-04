-- =====================================================================
-- PBL6 HOTEL MANAGEMENT - DUMMY / DEMO DATA (V4 PRUNED)
-- Run AFTER schema_v4_clean.sql.
-- Fictional PBL6 Academic Demo; not verified real-hotel data.
-- All monetary amounts are VND. Room base_price is per room/night;
-- service unit_price is per stored unit; applied prices remain historical.
-- Invoice service_charge sums existing ServiceUsage rows linked by invoice_id.
-- Keep stored discounts/deposits; retain existing demo tax arithmetic: 10% of subtotal.
-- Legacy loyalty scoring/history is retained pending a separate rule decision.
-- Room: AVAILABLE/OCCUPIED/CLEANING/MAINTENANCE.
-- Booking: PENDING_DEPOSIT/CONFIRMED/CHECKED_IN/CHECKED_OUT/CANCELED/EXPIRED.
-- BookingRoom in this seed: RESERVED/CHECKED_IN/CHECKED_OUT. No cross-entity aliases.
-- RoomType has no status field.
-- Password for all accounts: 123456 (BCrypt hashed)
-- =====================================================================

USE hotel_management;
SET NAMES utf8mb4;
-- Reproduce already observed generated timestamps; these are not effective dates.
SET @PBL6_SEED_PREVIOUS_TIME_ZONE = @@SESSION.time_zone;
SET time_zone = '+00:00';
SET timestamp = 1795277319;
START TRANSACTION;

-- ---------------------------------------------------------------------
-- 1. Roles, room types, service categories, shifts & loyalty tiers
-- ---------------------------------------------------------------------
INSERT INTO role (role_id, role_code, role_name, description) VALUES
(1,'ROLE_ADMIN','Administrator','System administration'),
(2,'ROLE_MANAGER','Hotel Manager','Hotel operations and approvals'),
(3,'ROLE_RECEPTIONIST','Receptionist','Bookings, check-in/out and payments'),
(4,'ROLE_HOUSEKEEPING','Housekeeping Staff','Room cleaning and room status'),
(5,'ROLE_MAINTENANCE','Maintenance Staff','Equipment and room maintenance'),
(6,'ROLE_SERVICE_STAFF','Service Staff','Guest service requests'),
(7,'ROLE_CUSTOMER','Customer','Online guest account');

INSERT INTO room_type (room_type_id,type_name,capacity,base_price,amenities,description) VALUES
(1,'Standard',2,850000.00,'Wi-Fi, TV, air conditioning','Standard room'),
(2,'Deluxe',2,1250000.00,'Wi-Fi, TV, minibar, balcony','Deluxe room'),
(3,'Suite',3,2400000.00,'Wi-Fi, TV, living area, bathtub','Suite room');

INSERT INTO service_category (category_id,category_name) VALUES
(1,'Food and Beverage'),
(2,'Laundry'),
(3,'Transportation'),
(4,'Wellness');

INSERT INTO shift (shift_id, shift_name, start_time, end_time, description) VALUES
(1, 'MORNING',   '06:00:00', '14:00:00', 'Ca sáng'),
(2, 'AFTERNOON', '14:00:00', '22:00:00', 'Ca chiều'),
(3, 'NIGHT',     '22:00:00', '06:00:00', 'Ca đêm');

INSERT INTO loyalty_tier (tier_id,tier_code,tier_name,tier_level,min_score,description) VALUES
(1,'SEASHELL','Seashell',1,0.00,'Entry tier'),
(2,'STARFISH','Starfish',2,10.00,'10 points and above'),
(3,'CORAL','Coral',3,30.00,'30 points and above'),
(4,'PEARL','Pearl',4,80.00,'80 points and above');

-- ---------------------------------------------------------------------
-- 2. Accounts and customers
-- ---------------------------------------------------------------------
INSERT INTO account
(account_id,username,password_hash,full_name,email,phone,role_id,status,created_at)
VALUES
(1,'admin','$2a$10$XQvafm9hfGEnTeeDuQKiFOf9uz09XklV15FUCfPv0PQTAu3mjYn9W','System Admin','admin@pbl6.local','0900000001',1,'ACTIVE','2026-01-01 08:00:00'),
(2,'manager','$2a$10$XQvafm9hfGEnTeeDuQKiFOf9uz09XklV15FUCfPv0PQTAu3mjYn9W','Hotel Manager','manager@pbl6.local','0900000002',2,'ACTIVE','2026-01-01 08:00:00'),
(3,'reception1','$2a$10$XQvafm9hfGEnTeeDuQKiFOf9uz09XklV15FUCfPv0PQTAu3mjYn9W','Receptionist One','reception1@pbl6.local','0900000003',3,'ACTIVE','2026-01-01 08:00:00'),
(4,'housekeeping1','$2a$10$XQvafm9hfGEnTeeDuQKiFOf9uz09XklV15FUCfPv0PQTAu3mjYn9W','Housekeeping One','housekeeping1@pbl6.local','0900000004',4,'ACTIVE','2026-01-01 08:00:00'),
(5,'maintenance1','$2a$10$XQvafm9hfGEnTeeDuQKiFOf9uz09XklV15FUCfPv0PQTAu3mjYn9W','Maintenance One','maintenance1@pbl6.local','0900000005',5,'ACTIVE','2026-01-01 08:00:00'),
(6,'service1','$2a$10$XQvafm9hfGEnTeeDuQKiFOf9uz09XklV15FUCfPv0PQTAu3mjYn9W','Service Staff One','service1@pbl6.local','0900000006',6,'ACTIVE','2026-01-01 08:00:00'),
(7,'customer1','$2a$10$XQvafm9hfGEnTeeDuQKiFOf9uz09XklV15FUCfPv0PQTAu3mjYn9W','Nguyen Minh Anh','customer1@pbl6.local','0910000001',7,'ACTIVE','2026-01-02 08:00:00'),
(8,'customer2','$2a$10$XQvafm9hfGEnTeeDuQKiFOf9uz09XklV15FUCfPv0PQTAu3mjYn9W','Tran Bao Ngoc','customer2@pbl6.local','0910000002',7,'ACTIVE','2026-01-03 08:00:00'),
(9,'customer3','$2a$10$XQvafm9hfGEnTeeDuQKiFOf9uz09XklV15FUCfPv0PQTAu3mjYn9W','Le Quoc Bao','bao@example.local','0910000003',7,'ACTIVE','2026-01-04 08:00:00'),
(10,'customer4','$2a$10$XQvafm9hfGEnTeeDuQKiFOf9uz09XklV15FUCfPv0PQTAu3mjYn9W','Pham Thu Ha','ha@example.local','0910000004',7,'ACTIVE','2026-01-05 08:00:00');

INSERT INTO customer
(customer_id,account_id,full_name,id_type,id_number,id_issue_date,id_issue_place,phone,email,nationality,created_at)
VALUES
(1,7,'Nguyen Minh Anh','CCCD','079201000001','2021-06-10','Da Nang','0910000001','customer1@pbl6.local','Vietnamese','2026-01-02 08:00:00'),
(2,8,'Tran Bao Ngoc','CCCD','079201000002','2021-07-11','Ho Chi Minh City','0910000002','customer2@pbl6.local','Vietnamese','2026-01-03 08:00:00'),
(3,9,'Le Quoc Bao','PASSPORT','P1234567','2020-02-12','Hanoi','0910000003','bao@example.local','Vietnamese','2026-01-04 08:00:00'),
(4,10,'Pham Thu Ha','PASSPORT','P7654321','2020-03-13','Hue','0910000004','ha@example.local','Vietnamese','2026-01-05 08:00:00');

-- All demo accounts use password 123456 (BCrypt, cost 10).
-- The same encoded value is safe to reuse; BCrypt verifies the password using its embedded salt.
UPDATE account
SET password_hash = '$2a$10$wGzABiH1g54StaNI2m/1VenZnthQLk6zm/23zfyzH9eRpwRT0NYw6'
WHERE account_id BETWEEN 1 AND 10;

-- ---------------------------------------------------------------------
-- 3. Rooms, services, work schedules, equipment, cashier shift
-- ---------------------------------------------------------------------
INSERT INTO room (room_id,room_number,room_type_id,floor,status,note) VALUES
(1,'101',1,1,'AVAILABLE','Near elevator'),
(2,'102',1,1,'AVAILABLE',NULL),
(3,'201',2,2,'AVAILABLE',NULL),
(4,'202',2,2,'AVAILABLE','Sea view'),
(5,'301',3,3,'AVAILABLE',NULL);

INSERT INTO service (service_id,category_id,service_name,unit_price,unit,is_active) VALUES
-- 1. Food and Beverage
(1,1,'Breakfast Set',180000.00,'person',1),
(5,1,'In-room Dining',250000.00,'order',1),
(6,1,'Welcome Drink & Fruit Basket',150000.00,'set',1),
(7,1,'Afternoon Tea Set',220000.00,'set',1),
(8,1,'Minibar Refreshment Package',160000.00,'package',1),
-- 2. Laundry
(3,2,'Express Laundry 3kg',120000.00,'package',1),
(9,2,'Suit & Evening Dress Dry Cleaning',150000.00,'piece',1),
(10,2,'Steam Ironing Service',60000.00,'piece',1),
-- 3. Transportation
(2,3,'Airport Transfer',350000.00,'trip',1),
(11,3,'Motorbike Rental (Full Day)',150000.00,'day',1),
(12,3,'Private City Tour Car (4 Hours)',800000.00,'trip',1),
-- 4. Wellness
(4,4,'Spa Session',500000.00,'session',1),
(13,4,'Foot & Neck Massage (45 mins)',300000.00,'session',1),
(14,4,'Sauna & Jacuzzi Access',200000.00,'person',1),
(15,4,'Yoga & Meditation Morning Class',180000.00,'session',1);

-- Expanded work schedules for calendar views (December 2026)
INSERT INTO work_schedule (schedule_id, account_id, shift_id, work_date, status, note) VALUES
-- Account 3 (Front desk shift) - December 2026
(1,  3, 1, '2026-12-01', 'COMPLETED', 'Front desk shift'),
(2,  3, 1, '2026-12-02', 'COMPLETED', 'Front desk shift'),
(3,  3, 1, '2026-12-03', 'SCHEDULED', 'Front desk shift'),
(4,  3, 1, '2026-12-04', 'SCHEDULED', 'Front desk shift'),
(5,  3, 1, '2026-12-05', 'SCHEDULED', 'Front desk shift'),
(6,  3, 1, '2026-12-06', 'SCHEDULED', 'Front desk shift'),
(7,  3, 1, '2026-12-07', 'SCHEDULED', 'Front desk shift'),
(8,  3, 1, '2026-12-08', 'SCHEDULED', 'Front desk shift'),
(9,  3, 1, '2026-12-09', 'SCHEDULED', 'Front desk shift'),
(10, 3, 1, '2026-12-10', 'SCHEDULED', 'Front desk shift'),
(11, 3, 1, '2026-12-11', 'SCHEDULED', 'Front desk shift'),
(12, 3, 1, '2026-12-12', 'SCHEDULED', 'Front desk shift'),
(13, 3, 1, '2026-12-13', 'SCHEDULED', 'Front desk shift'),
(14, 3, 1, '2026-12-14', 'SCHEDULED', 'Front desk shift'),
(15, 3, 1, '2026-12-15', 'SCHEDULED', 'Front desk shift'),
(16, 3, 1, '2026-12-16', 'SCHEDULED', 'Front desk shift'),
(17, 3, 1, '2026-12-17', 'SCHEDULED', 'Front desk shift'),
(18, 3, 1, '2026-12-18', 'SCHEDULED', 'Front desk shift'),
(19, 3, 1, '2026-12-19', 'SCHEDULED', 'Front desk shift'),
(20, 3, 1, '2026-12-20', 'SCHEDULED', 'Front desk shift'),
(21, 3, 1, '2026-12-21', 'SCHEDULED', 'Front desk shift'),
(22, 3, 1, '2026-12-22', 'SCHEDULED', 'Front desk shift'),
(23, 3, 1, '2026-12-23', 'SCHEDULED', 'Front desk shift'),
(24, 3, 1, '2026-12-24', 'SCHEDULED', 'Front desk shift'),
(25, 3, 1, '2026-12-25', 'SCHEDULED', 'Front desk shift'),
(26, 3, 1, '2026-12-26', 'SCHEDULED', 'Front desk shift'),
(27, 3, 1, '2026-12-27', 'SCHEDULED', 'Front desk shift'),
(28, 3, 1, '2026-12-28', 'SCHEDULED', 'Front desk shift'),
(29, 3, 1, '2026-12-29', 'SCHEDULED', 'Front desk shift'),
(30, 3, 1, '2026-12-30', 'SCHEDULED', 'Front desk shift'),
(31, 3, 1, '2026-12-31', 'SCHEDULED', 'Front desk shift'),

-- Account 4 (Housekeeping shift) - December 2026
(32, 4, 1, '2026-12-01', 'COMPLETED', 'Housekeeping shift'),
(33, 4, 1, '2026-12-02', 'COMPLETED', 'Housekeeping shift'),
(34, 4, 1, '2026-12-03', 'SCHEDULED', 'Housekeeping shift'),
(35, 4, 1, '2026-12-04', 'SCHEDULED', 'Housekeeping shift'),
(36, 4, 1, '2026-12-05', 'SCHEDULED', 'Housekeeping shift'),
(37, 4, 1, '2026-12-06', 'SCHEDULED', 'Housekeeping shift'),
(38, 4, 1, '2026-12-07', 'SCHEDULED', 'Housekeeping shift'),
(39, 4, 1, '2026-12-08', 'SCHEDULED', 'Housekeeping shift'),
(40, 4, 1, '2026-12-09', 'SCHEDULED', 'Housekeeping shift'),
(41, 4, 1, '2026-12-10', 'SCHEDULED', 'Housekeeping shift'),
(42, 4, 1, '2026-12-11', 'SCHEDULED', 'Housekeeping shift'),
(43, 4, 1, '2026-12-12', 'SCHEDULED', 'Housekeeping shift'),
(44, 4, 1, '2026-12-13', 'SCHEDULED', 'Housekeeping shift'),
(45, 4, 1, '2026-12-14', 'SCHEDULED', 'Housekeeping shift'),
(46, 4, 1, '2026-12-15', 'SCHEDULED', 'Housekeeping shift'),
(47, 4, 1, '2026-12-16', 'SCHEDULED', 'Housekeeping shift'),
(48, 4, 1, '2026-12-17', 'SCHEDULED', 'Housekeeping shift'),
(49, 4, 1, '2026-12-18', 'SCHEDULED', 'Housekeeping shift'),
(50, 4, 1, '2026-12-19', 'SCHEDULED', 'Housekeeping shift'),
(51, 4, 1, '2026-12-20', 'SCHEDULED', 'Housekeeping shift'),
(52, 4, 1, '2026-12-21', 'SCHEDULED', 'Housekeeping shift'),
(53, 4, 1, '2026-12-22', 'SCHEDULED', 'Housekeeping shift'),
(54, 4, 1, '2026-12-23', 'SCHEDULED', 'Housekeeping shift'),
(55, 4, 1, '2026-12-24', 'SCHEDULED', 'Housekeeping shift'),
(56, 4, 1, '2026-12-25', 'SCHEDULED', 'Housekeeping shift'),
(57, 4, 1, '2026-12-26', 'SCHEDULED', 'Housekeeping shift'),
(58, 4, 1, '2026-12-27', 'SCHEDULED', 'Housekeeping shift'),
(59, 4, 1, '2026-12-28', 'SCHEDULED', 'Housekeeping shift'),
(60, 4, 1, '2026-12-29', 'SCHEDULED', 'Housekeeping shift'),
(61, 4, 1, '2026-12-30', 'SCHEDULED', 'Housekeeping shift'),
(62, 4, 1, '2026-12-31', 'SCHEDULED', 'Housekeeping shift'),

-- Account 5 (Maintenance shift) - December 2026
(63, 5, 2, '2026-12-01', 'COMPLETED', 'Maintenance shift'),
(64, 5, 2, '2026-12-02', 'COMPLETED', 'Maintenance shift'),
(65, 5, 2, '2026-12-03', 'SCHEDULED', 'Maintenance shift'),
(66, 5, 2, '2026-12-04', 'SCHEDULED', 'Maintenance shift'),
(67, 5, 2, '2026-12-05', 'SCHEDULED', 'Maintenance shift'),
(68, 5, 2, '2026-12-06', 'SCHEDULED', 'Maintenance shift'),
(69, 5, 2, '2026-12-07', 'SCHEDULED', 'Maintenance shift'),
(70, 5, 2, '2026-12-08', 'SCHEDULED', 'Maintenance shift'),
(71, 5, 2, '2026-12-09', 'SCHEDULED', 'Maintenance shift'),
(72, 5, 2, '2026-12-10', 'SCHEDULED', 'Maintenance shift'),
(73, 5, 2, '2026-12-11', 'SCHEDULED', 'Maintenance shift'),
(74, 5, 2, '2026-12-12', 'SCHEDULED', 'Maintenance shift'),
(75, 5, 2, '2026-12-13', 'SCHEDULED', 'Maintenance shift'),
(76, 5, 2, '2026-12-14', 'SCHEDULED', 'Maintenance shift'),
(77, 5, 2, '2026-12-15', 'SCHEDULED', 'Maintenance shift'),
(78, 5, 2, '2026-12-16', 'SCHEDULED', 'Maintenance shift'),
(79, 5, 2, '2026-12-17', 'SCHEDULED', 'Maintenance shift'),
(80, 5, 2, '2026-12-18', 'SCHEDULED', 'Maintenance shift'),
(81, 5, 2, '2026-12-19', 'SCHEDULED', 'Maintenance shift'),
(82, 5, 2, '2026-12-20', 'SCHEDULED', 'Maintenance shift'),
(83, 5, 2, '2026-12-21', 'SCHEDULED', 'Maintenance shift'),
(84, 5, 2, '2026-12-22', 'SCHEDULED', 'Maintenance shift'),
(85, 5, 2, '2026-12-23', 'SCHEDULED', 'Maintenance shift'),
(86, 5, 2, '2026-12-24', 'SCHEDULED', 'Maintenance shift'),
(87, 5, 2, '2026-12-25', 'SCHEDULED', 'Maintenance shift'),
(88, 5, 2, '2026-12-26', 'SCHEDULED', 'Maintenance shift'),
(89, 5, 2, '2026-12-27', 'SCHEDULED', 'Maintenance shift'),
(90, 5, 2, '2026-12-28', 'SCHEDULED', 'Maintenance shift'),
(91, 5, 2, '2026-12-29', 'SCHEDULED', 'Maintenance shift'),
(92, 5, 2, '2026-12-30', 'SCHEDULED', 'Maintenance shift'),
(93, 5, 2, '2026-12-31', 'SCHEDULED', 'Maintenance shift'),

-- Account 6 (Service shift) - December 2026
(94, 6, 2, '2026-12-01', 'COMPLETED', 'Service shift'),
(95, 6, 2, '2026-12-02', 'COMPLETED', 'Service shift'),
(96, 6, 2, '2026-12-03', 'SCHEDULED', 'Service shift'),
(97, 6, 2, '2026-12-04', 'SCHEDULED', 'Service shift'),
(98, 6, 2, '2026-12-05', 'SCHEDULED', 'Service shift'),
(99, 6, 2, '2026-12-06', 'SCHEDULED', 'Service shift'),
(100, 6, 2, '2026-12-07', 'SCHEDULED', 'Service shift'),
(101, 6, 2, '2026-12-08', 'SCHEDULED', 'Service shift'),
(102, 6, 2, '2026-12-09', 'SCHEDULED', 'Service shift'),
(103, 6, 2, '2026-12-10', 'SCHEDULED', 'Service shift'),
(104, 6, 2, '2026-12-11', 'SCHEDULED', 'Service shift'),
(105, 6, 2, '2026-12-12', 'SCHEDULED', 'Service shift'),
(106, 6, 2, '2026-12-13', 'SCHEDULED', 'Service shift'),
(107, 6, 2, '2026-12-14', 'SCHEDULED', 'Service shift'),
(108, 6, 2, '2026-12-15', 'SCHEDULED', 'Service shift'),
(109, 6, 2, '2026-12-16', 'SCHEDULED', 'Service shift'),
(110, 6, 2, '2026-12-17', 'SCHEDULED', 'Service shift'),
(111, 6, 2, '2026-12-18', 'SCHEDULED', 'Service shift'),
(112, 6, 2, '2026-12-19', 'SCHEDULED', 'Service shift'),
(113, 6, 2, '2026-12-20', 'SCHEDULED', 'Service shift'),
(114, 6, 2, '2026-12-21', 'SCHEDULED', 'Service shift'),
(115, 6, 2, '2026-12-22', 'SCHEDULED', 'Service shift'),
(116, 6, 2, '2026-12-23', 'SCHEDULED', 'Service shift'),
(117, 6, 2, '2026-12-24', 'SCHEDULED', 'Service shift'),
(118, 6, 2, '2026-12-25', 'SCHEDULED', 'Service shift'),
(119, 6, 2, '2026-12-26', 'SCHEDULED', 'Service shift'),
(120, 6, 2, '2026-12-27', 'SCHEDULED', 'Service shift'),
(121, 6, 2, '2026-12-28', 'SCHEDULED', 'Service shift'),
(122, 6, 2, '2026-12-29', 'SCHEDULED', 'Service shift'),
(123, 6, 2, '2026-12-30', 'SCHEDULED', 'Service shift'),
(124, 6, 2, '2026-12-31', 'SCHEDULED', 'Service shift');

INSERT INTO equipment (equipment_id,room_id,equipment_name,serial_number,status,note) VALUES
(1,1,'Air Conditioner','AC-101-001','WORKING',NULL),
(2,3,'Television','TV-201-001','WORKING',NULL),
(4,NULL,'Lobby Printer','PRN-LOBBY-01','WORKING','Shared equipment');

INSERT INTO cashier_shift
(cashier_shift_id,account_id,schedule_id,start_time,end_time,opening_cash,closing_cash_actual,status,received_by,handover_note)
VALUES
(1,3,3,'2026-12-03 06:00:00','2026-12-03 14:00:00',5000000.00,6350000.00,'CLOSED',2,'Shift handed over to manager');

-- ---------------------------------------------------------------------
-- 4. Loyalty benefits (No tier inheritance; every free service has a quota)
-- ---------------------------------------------------------------------
INSERT INTO tier_benefit
(tier_benefit_id,tier_id,service_id,benefit_type,benefit_name,discount_percent,quota,period_type,is_active,description)
VALUES
-- Tier 1: SEASHELL
(1,1,6,'FREE_SERVICE','Seashell welcome drink',NULL,1,'YEAR',1,'1 Welcome Drink & Fruit Basket per calendar year'),
-- Tier 2: STARFISH
(2,2,NULL,'ROOM_DISCOUNT','Starfish room discount',5.00,NULL,'YEAR',1,'5 percent room discount, unlimited per calendar year'),
(3,2,1,'FREE_SERVICE','Starfish daily breakfast',NULL,1,'DAY',1,'1 complimentary Breakfast Set per calendar day'),
-- Tier 3: CORAL
(4,3,NULL,'ROOM_DISCOUNT','Coral room discount',10.00,NULL,'YEAR',1,'10 percent room discount, unlimited per calendar year'),
(5,3,1,'FREE_SERVICE','Coral daily breakfast',NULL,1,'DAY',1,'1 complimentary Breakfast Set per calendar day'),
(6,3,3,'FREE_SERVICE','Coral monthly laundry allowance',NULL,1,'MONTH',1,'1 Express Laundry 3kg package per calendar month'),
(7,3,14,'FREE_SERVICE','Coral sauna & jacuzzi pass',NULL,2,'MONTH',1,'2 Sauna & Jacuzzi passes per calendar month'),
-- Tier 4: PEARL
(8,4,NULL,'ROOM_DISCOUNT','Pearl room discount',15.00,NULL,'YEAR',1,'15 percent room discount, unlimited per calendar year'),
(9,4,1,'FREE_SERVICE','Pearl daily breakfast',NULL,2,'DAY',1,'2 complimentary Breakfast Sets per calendar day'),
(10,4,3,'FREE_SERVICE','Pearl monthly laundry allowance',NULL,2,'MONTH',1,'2 Express Laundry 3kg packages per calendar month'),
(11,4,2,'FREE_SERVICE','Pearl airport transfer',NULL,2,'YEAR',1,'2 complimentary Airport Transfers per calendar year'),
(12,4,4,'FREE_SERVICE','Pearl annual spa session',NULL,1,'YEAR',1,'1 complimentary Spa Session per calendar year');

INSERT INTO customer_loyalty
(customer_id,tier_id,total_stay_days,total_spent,total_score,tier_updated_at,joined_at)
VALUES
(1,4,18,96500000.00,96.50,'2026-10-01 10:00:00','2025-01-01 09:00:00'),
(2,3,9,36500000.00,36.50,'2026-09-15 10:00:00','2025-03-01 09:00:00'),
(3,2,4,12500000.00,12.50,'2026-08-20 10:00:00','2025-05-01 09:00:00'),
(4,1,0,0.00,0.00,'2026-01-05 08:00:00','2026-01-05 08:00:00');

-- ---------------------------------------------------------------------
-- 5. Bookings, invoices, service usage
-- ---------------------------------------------------------------------
INSERT INTO booking
(booking_id,booking_code,customer_id,created_by,check_in_date,check_out_date,guest_count,status,deposit_required,source,note,created_at)
VALUES
(1,'BK-2026-0001',1,3,'2026-12-01','2026-12-02',2,'CHECKED_OUT',1000000.00,'DIRECT','Pearl member completed stay','2026-11-25 09:00:00'),
(2,'BK-2026-0002',1,3,'2026-12-01','2026-12-02',2,'CHECKED_OUT',1000000.00,'ONLINE','Pearl member second completed stay','2026-11-26 10:00:00'),
(3,'BK-2026-0003',2,3,'2026-12-01','2026-12-02',2,'CHECKED_OUT',1500000.00,'DIRECT','Coral member completed stay','2026-11-27 11:00:00'),
(4,'BK-2026-0004',2,3,'2026-12-08','2026-12-11',2,'CONFIRMED',800000.00,'ONLINE','Coral member upcoming stay','2026-12-01 12:00:00'),
(5,'BK-2026-0005',1,3,'2026-12-05','2026-12-10',4,'CONFIRMED',0.00,'DIRECT','Pearl member reservation containing two rooms','2026-12-02 09:00:00'),
(6,'BK-2026-0006',3,3,'2026-12-12','2026-12-15',1,'CONFIRMED',1000000.00,'ONLINE','Starfish member upcoming stay','2026-12-02 10:00:00'),
(7,'BK-2026-0007',4,3,'2026-12-29','2026-12-31',2,'CONFIRMED',500000.00,'ONLINE','Seashell member upcoming stay','2026-12-02 11:00:00');

INSERT INTO booking_room
(booking_room_id,booking_id,room_id,planned_checkin,planned_checkout,status,actual_checkin,actual_checkout,price_applied)
VALUES
(1,1,3,'2026-12-01','2026-12-02','CHECKED_OUT','2026-12-01 14:00:00','2026-12-02 11:00:00',1250000.00),
(2,2,4,'2026-12-01','2026-12-02','CHECKED_OUT','2026-12-01 14:00:00','2026-12-02 11:00:00',1250000.00),
(3,3,5,'2026-12-01','2026-12-02','CHECKED_OUT','2026-12-01 14:00:00','2026-12-02 11:00:00',2400000.00),
(4,4,2,'2026-12-08','2026-12-11','RESERVED',NULL,NULL,850000.00),
(5,5,3,'2026-12-05','2026-12-10','RESERVED',NULL,NULL,1250000.00),
(6,6,1,'2026-12-12','2026-12-15','RESERVED',NULL,NULL,850000.00),
(7,7,5,'2026-12-29','2026-12-31','RESERVED',NULL,NULL,2400000.00),
(8,5,4,'2026-12-05','2026-12-10','RESERVED',NULL,NULL,1250000.00);

INSERT INTO invoice
(invoice_id,invoice_number,booking_id,issued_by,room_charge,service_charge,tax_amount,discount_amount,deposit_applied,total_amount,status,issued_at)
VALUES
(1,'INV-2026-0001',1,3,3750000.00,360000.00,411000.00,562500.00,1000000.00,2958500.00,'PAID','2026-12-02 11:30:00'),
(2,'INV-2026-0002',2,3,2500000.00,0.00,250000.00,375000.00,1000000.00,1375000.00,'PAID','2026-12-02 11:30:00'),
(3,'INV-2026-0003',3,3,7200000.00,250000.00,745000.00,720000.00,1500000.00,5975000.00,'PAID','2026-12-02 11:30:00');

INSERT INTO service_usage
(usage_id,booking_id,service_id,invoice_id,quantity,unit_price_applied,discount_amount,total_price,status,recorded_by,used_at)
VALUES
(2,1,1,1,2,180000.00,0.00,360000.00,'COMPLETED',6,'2026-12-02 07:30:00'),
(3,3,5,3,1,250000.00,0.00,250000.00,'COMPLETED',6,'2026-12-01 19:00:00');

-- ---------------------------------------------------------------------
-- 6. Vouchers, payments, service requests, maintenance & room cleaning
-- ---------------------------------------------------------------------
INSERT INTO voucher
(voucher_id,created_by,voucher_code,voucher_name,description,discount_type,discount_value,max_discount_amount,min_order_amount,usage_limit,usage_limit_per_customer,valid_from,valid_to,is_active)
VALUES
(1,1,'WELCOME10','Welcome 10 Percent','Demo voucher for first booking','PERCENT',10.00,1000000.00,1000000.00,100,1,'2026-01-01 00:00:00','2027-12-31 23:59:59',1),
(2,1,'FLAT200','Flat 200K','Fixed discount demo','FIXED',200000.00,NULL,1500000.00,50,1,'2026-01-01 00:00:00','2027-12-31 23:59:59',1);

INSERT INTO payment
(payment_id,booking_id,invoice_id,cashier_shift_id,type,method,amount,received_by,approved_by,note,paid_at)
VALUES
(1,1,NULL,1,'DEPOSIT','CASH',1000000.00,3,2,'Booking deposit','2026-11-25 09:05:00'),
(2,1,1,1,'PAYMENT','CARD',2958500.00,3,2,'Final invoice payment','2026-12-02 11:35:00'),
(3,2,NULL,1,'DEPOSIT','BANK_TRANSFER',1000000.00,3,2,'Booking deposit','2026-11-26 10:05:00'),
(4,2,2,1,'PAYMENT','BANK_TRANSFER',1375000.00,3,2,'Final invoice payment','2026-12-02 11:35:00'),
(5,3,NULL,1,'DEPOSIT','CASH',1500000.00,3,2,'Booking deposit','2026-11-27 11:05:00'),
(6,3,3,1,'PAYMENT','CARD',5975000.00,3,2,'Final invoice payment','2026-12-02 11:35:00');

-- Service Requests matching new status lifecycle (PENDING -> DELIVERING -> COMPLETED)
INSERT INTO service_request
(service_request_id,booking_id,room_id,service_id,customer_id,assigned_to,invoice_id,quantity,fee_amount,status,note,requested_at,completed_at)
VALUES
(1,3,5,3,2,6,3,1,0.00,'COMPLETED','Hội viên hạng Coral dùng ưu đãi miễn phí.','2026-12-02 08:30:00','2026-12-02 10:00:00'),
(2,6,1,2,3,6,NULL,1,350000.00,'DELIVERING','Airport pickup request assigned to service staff 1','2026-12-03 14:00:00',NULL),
(3,4,2,1,2,NULL,NULL,2,360000.00,'PENDING','Breakfast set in-room dining requested by guest','2026-12-03 20:00:00',NULL),
-- Loyalty benefit requests of customer 1 (Pearl) on the upcoming two-room stay BK-2026-0005, room 201
(4,5,3,3,1,6,NULL,1,0.00,'DELIVERING','Hội viên hạng Pearl dùng ưu đãi miễn phí. Khách ghi chú: giao trước 16h.','2026-12-03 09:10:00',NULL),
(5,5,3,1,1,6,NULL,1,0.00,'COMPLETED','Hội viên hạng Pearl dùng ưu đãi miễn phí.','2026-12-03 07:30:00','2026-12-03 08:00:00'),
(6,5,3,2,1,NULL,NULL,1,0.00,'PENDING','Hội viên hạng Pearl dùng ưu đãi miễn phí. Khách ghi chú: đón lúc 6h sáng.','2026-12-03 09:20:00',NULL);

-- Maintenance Requests (Assigned to ROLE_MAINTENANCE account 5)
INSERT INTO maintenance_request
(request_id,room_id,equipment_id,reported_by,assigned_to,confirmed_by,title,description,priority,status,resolution_note,reported_at,started_at,completed_at,confirmed_at)
VALUES
(2,3,2,4,5,2,'TV remote not responding','Replace remote batteries','LOW','CONFIRMED','Remote batteries replaced and tested','2026-12-02 09:00:00','2026-12-02 09:15:00','2026-12-02 09:45:00','2026-12-02 10:00:00');

-- Room Cleaning Requests (Assigned to ROLE_HOUSEKEEPING account 4)
INSERT INTO roomcleaning_request
(cleaning_id, room_id, booking_id, requested_by, assigned_to, priority, status, note, requested_at, started_at, completed_at)
VALUES
(1, 3, NULL, 3, 4, 'MEDIUM', 'IN_PROGRESS', 'Dọn phòng định kỳ: Khách yêu cầu dọn phòng và thay ga giường. Đang thực hiện dọn phòng', '2026-12-03 09:00:00', '2026-12-03 09:15:00', NULL),
(2, 2, NULL, 3, 4, 'HIGH', 'COMPLETED', 'Dọn phòng sau Check-out: Dọn dẹp và khử trùng phòng 102. Hoàn tất vệ sinh phòng', '2026-12-02 11:00:00', '2026-12-02 11:15:00', '2026-12-02 12:00:00');

-- ---------------------------------------------------------------------
-- 7. Loyalty transactions, benefit redemptions & audit log (Text format)
-- ---------------------------------------------------------------------
INSERT INTO loyalty_transaction
(txn_id,customer_id,invoice_id,created_by,txn_type,stay_days,amount_spent,score_earned,note,created_at)
VALUES
(1,1,1,NULL,'EARN',3,2958500.00,29.59,'Points earned from invoice 1','2026-12-02 11:40:00'),
(2,1,2,NULL,'EARN',2,1375000.00,13.75,'Points earned from invoice 2','2026-12-02 11:40:00'),
(3,2,3,NULL,'EARN',3,5832000.00,58.32,'Points earned from invoice 3','2026-12-02 11:40:00'),
(4,3,NULL,2,'ADJUST',0,0.00,2.00,'Manual loyalty adjustment','2026-12-05 09:00:00');

-- Free-service benefit uses only (room discounts are applied automatically on the invoice).
-- Each use points at the service request it created; the quota trigger fills period_start / counters.
INSERT INTO benefit_redemption
(redemption_id,customer_id,tier_benefit_id,booking_id,service_request_id,idempotency_key,value_amount,note,status,redeemed_at)
VALUES
(1,2,6,3,1,'seed-redeem-1',120000.00,NULL,'APPLIED','2026-12-02 08:30:00'),
(2,1,10,5,4,'seed-redeem-2',120000.00,'giao trước 16h','APPLIED','2026-12-03 09:10:00'),
(3,1,9,5,5,'seed-redeem-3',180000.00,NULL,'APPLIED','2026-12-03 07:30:00'),
(4,1,11,5,6,'seed-redeem-4',350000.00,'đón lúc 6h sáng','APPLIED','2026-12-03 09:20:00');

-- Insert audit_log values as standard text / formatted JSON strings
INSERT INTO audit_log
(log_id,account_id,module_name,action_type,target_table,target_id,old_value,new_value,ip_address,logged_at)
VALUES
(1,3,'BOOKING','CREATE','booking',4,NULL,'{"booking_code":"BK-2026-0004","status":"CONFIRMED"}','127.0.0.1','2026-12-01 12:01:00'),
(2,2,'MAINTENANCE','CONFIRM','maintenance_request',2,'{"status":"IN_PROGRESS"}','{"status":"CONFIRMED"}','127.0.0.1','2026-12-02 10:01:00');

-- Preserve the observed normalization timestamp for invoice 3.
UPDATE invoice SET updated_at = '2026-11-21 16:43:23' WHERE invoice_id = 3;
COMMIT;
SET timestamp = DEFAULT;
SET time_zone = @PBL6_SEED_PREVIOUS_TIME_ZONE;

-- ---------------------------------------------------------------------
-- 8. Quick Verification Queries
-- ---------------------------------------------------------------------
SELECT 'accounts' AS table_name, COUNT(*) AS rows_count FROM account
UNION ALL SELECT 'work_schedules', COUNT(*) FROM work_schedule
UNION ALL SELECT 'roomcleaning_requests', COUNT(*) FROM roomcleaning_request
UNION ALL SELECT 'maintenance_requests', COUNT(*) FROM maintenance_request
UNION ALL SELECT 'service_requests', COUNT(*) FROM service_request
UNION ALL SELECT 'benefit_redemptions', COUNT(*) FROM benefit_redemption
UNION ALL SELECT 'audit_logs', COUNT(*) FROM audit_log;
-- Active booking room distribution: Pearl/customer 1 = 2 rooms; each other customer = 1 room.
SELECT b.customer_id, cl.tier_id, COUNT(br.booking_room_id) AS booked_rooms
FROM booking b
JOIN booking_room br ON br.booking_id = b.booking_id
JOIN customer_loyalty cl ON cl.customer_id = b.customer_id
WHERE b.status IN ('PENDING_DEPOSIT','CONFIRMED','CHECKED_IN')
  AND b.check_out_date > CURRENT_DATE()
GROUP BY b.customer_id, cl.tier_id
ORDER BY cl.tier_id DESC;
