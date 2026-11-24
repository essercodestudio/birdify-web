-- Estrutura do banco Birdify (sem dados), gerada de 'golf_db' LOCAL em 2026-11-23.
-- Gerado por scripts/local/gerar-base-sql.sh. Não editar à mão.
-- Já inclui todas as migrations até a linha abaixo; scripts/local/novo-banco.sh
-- aplica por cima só as migrations com nome MAIOR que esta.
-- ULTIMA_MIGRATION: 2026_09_12_tournaments_rich_details.sql


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
DROP TABLE IF EXISTS `admin_score_audit`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `admin_score_audit` (
  `id` int NOT NULL AUTO_INCREMENT,
  `club_id` int NOT NULL,
  `admin_user_id` int DEFAULT NULL,
  `context` enum('tournament','training') NOT NULL,
  `tournament_id` int DEFAULT NULL,
  `training_group_id` int DEFAULT NULL,
  `target_user_id` int DEFAULT NULL,
  `target_dupla_id` int DEFAULT NULL,
  `hole_number` int NOT NULL,
  `round_number` tinyint unsigned DEFAULT NULL,
  `previous_strokes` int DEFAULT NULL,
  `previous_result_kind` enum('hio','albatross','eagle','birdie','par','bogey','double_bogey','triple_bogey') DEFAULT NULL,
  `new_strokes` int DEFAULT NULL,
  `new_result_kind` enum('hio','albatross','eagle','birdie','par','bogey','double_bogey','triple_bogey') DEFAULT NULL,
  `action` enum('insert','update','delete') NOT NULL,
  `reason` varchar(255) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_asa_admin` (`admin_user_id`),
  KEY `fk_asa_target` (`target_user_id`),
  KEY `idx_asa_club_created` (`club_id`,`created_at`),
  KEY `idx_asa_tournament` (`tournament_id`,`created_at`),
  KEY `idx_asa_training` (`training_group_id`,`created_at`),
  KEY `fk_asa_target_dupla` (`target_dupla_id`),
  CONSTRAINT `fk_asa_admin` FOREIGN KEY (`admin_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_asa_club` FOREIGN KEY (`club_id`) REFERENCES `clubs` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_asa_target` FOREIGN KEY (`target_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_asa_target_dupla` FOREIGN KEY (`target_dupla_id`) REFERENCES `tournament_duplas` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_asa_tgroup` FOREIGN KEY (`training_group_id`) REFERENCES `training_groups` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_asa_tourn` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `circuit_point_rules`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `circuit_point_rules` (
  `id` int NOT NULL AUTO_INCREMENT,
  `circuit_id` int NOT NULL,
  `position` int NOT NULL,
  `points` decimal(8,2) NOT NULL DEFAULT '0.00',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_circuit_position` (`circuit_id`,`position`),
  CONSTRAINT `circuit_point_rules_ibfk_1` FOREIGN KEY (`circuit_id`) REFERENCES `circuits` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `circuit_sponsors`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `circuit_sponsors` (
  `circuit_id` int NOT NULL,
  `sponsor_id` int NOT NULL,
  `display_order` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`circuit_id`,`sponsor_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `circuit_stages`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `circuit_stages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `circuit_id` int NOT NULL,
  `tournament_id` int NOT NULL,
  `stage_number` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_circuit_stage` (`circuit_id`,`stage_number`),
  UNIQUE KEY `uq_circuit_tournament` (`circuit_id`,`tournament_id`),
  KEY `tournament_id` (`tournament_id`),
  CONSTRAINT `circuit_stages_ibfk_1` FOREIGN KEY (`circuit_id`) REFERENCES `circuits` (`id`) ON DELETE CASCADE,
  CONSTRAINT `circuit_stages_ibfk_2` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `circuits`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `circuits` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(120) NOT NULL,
  `description` text,
  `total_stages` int NOT NULL DEFAULT '0',
  `has_discard` tinyint(1) NOT NULL DEFAULT '0',
  `club_id` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `num_discards` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `club_id` (`club_id`),
  CONSTRAINT `circuits_ibfk_1` FOREIGN KEY (`club_id`) REFERENCES `clubs` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `club_admins`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `club_admins` (
  `user_id` int NOT NULL,
  `club_id` int NOT NULL,
  PRIMARY KEY (`user_id`,`club_id`),
  KEY `club_id` (`club_id`),
  CONSTRAINT `club_admins_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `club_admins_ibfk_2` FOREIGN KEY (`club_id`) REFERENCES `clubs` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `club_tee_settings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `club_tee_settings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `club_id` int NOT NULL,
  `interval_minutes` int NOT NULL DEFAULT '10',
  `max_players_per_slot` int NOT NULL DEFAULT '36',
  `max_group_size` int NOT NULL DEFAULT '4',
  `opening_time` time NOT NULL DEFAULT '07:00:00',
  `closing_time` time NOT NULL DEFAULT '17:00:00',
  `active_days` varchar(20) NOT NULL DEFAULT '0,1,2,3,4,5,6',
  `min_advance_hours` int NOT NULL DEFAULT '24',
  `max_advance_days` int NOT NULL DEFAULT '14',
  `cancellation_hours` int NOT NULL DEFAULT '12',
  `auto_confirm` tinyint(1) NOT NULL DEFAULT '0',
  `is_paid` tinyint(1) NOT NULL DEFAULT '0',
  `fee_value` decimal(10,2) DEFAULT NULL,
  `pix_key` varchar(200) DEFAULT NULL,
  `pix_key_type` varchar(30) DEFAULT NULL,
  `whatsapp_number` varchar(30) DEFAULT NULL,
  `instructions` text,
  `active` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `club_id` (`club_id`),
  CONSTRAINT `fk_tee_settings_club` FOREIGN KEY (`club_id`) REFERENCES `clubs` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `clubs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `clubs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `domain` varchar(255) NOT NULL,
  `logo_url` varchar(255) DEFAULT NULL,
  `primary_color` varchar(50) DEFAULT '#22c55e',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `background_color` varchar(7) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `domain` (`domain`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `course_holes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `course_holes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `course_id` int NOT NULL,
  `hole_number` int NOT NULL,
  `par` int NOT NULL,
  `yards_white` int DEFAULT '0',
  `yards_yellow` int DEFAULT '0',
  `yards_blue` int DEFAULT '0',
  `yards_red` int DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `course_id` (`course_id`),
  CONSTRAINT `course_holes_ibfk_1` FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `course_tee_rules`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `course_tee_rules` (
  `id` int NOT NULL AUTO_INCREMENT,
  `course_id` int NOT NULL,
  `gender` enum('M','F','ALL') NOT NULL DEFAULT 'ALL',
  `tee_color` enum('white','yellow','blue','red') DEFAULT NULL,
  `tee_id` int DEFAULT NULL,
  `handicap_min` decimal(4,1) NOT NULL,
  `handicap_max` decimal(4,1) NOT NULL,
  `display_order` int NOT NULL DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ctr_course_gender` (`course_id`,`gender`),
  KEY `fk_ctr_tee` (`tee_id`),
  CONSTRAINT `fk_ctr_course` FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ctr_tee` FOREIGN KEY (`tee_id`) REFERENCES `course_tees` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `course_tees`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `course_tees` (
  `id` int NOT NULL AUTO_INCREMENT,
  `course_id` int NOT NULL,
  `tee_name` varchar(60) NOT NULL,
  `color_hex` char(7) NOT NULL,
  `display_order` int NOT NULL DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ct_course_name` (`course_id`,`tee_name`),
  KEY `idx_ct_course_order` (`course_id`,`display_order`),
  CONSTRAINT `fk_ct_course` FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `course_yard_slot_map`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `course_yard_slot_map` (
  `course_id` int NOT NULL,
  `slot` enum('white','yellow','blue','red') NOT NULL,
  `tee_id` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`course_id`,`slot`),
  KEY `fk_cysm_tee` (`tee_id`),
  KEY `idx_cysm_course` (`course_id`),
  CONSTRAINT `fk_cysm_course` FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cysm_tee` FOREIGN KEY (`tee_id`) REFERENCES `course_tees` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `courses`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `courses` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `city` varchar(100) DEFAULT NULL,
  `state` varchar(2) DEFAULT NULL,
  `location` varchar(200) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `club_id` int DEFAULT '1',
  PRIMARY KEY (`id`),
  KEY `fk_course_club` (`club_id`),
  CONSTRAINT `fk_course_club` FOREIGN KEY (`club_id`) REFERENCES `clubs` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `group_duplas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `group_duplas` (
  `group_id` int NOT NULL,
  `dupla_id` int NOT NULL,
  `handicap` decimal(4,1) DEFAULT NULL,
  PRIMARY KEY (`group_id`,`dupla_id`),
  KEY `idx_gd_dupla` (`dupla_id`),
  CONSTRAINT `fk_gd_dupla` FOREIGN KEY (`dupla_id`) REFERENCES `tournament_duplas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_gd_group` FOREIGN KEY (`group_id`) REFERENCES `tournament_groups` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `group_players`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `group_players` (
  `group_id` int NOT NULL,
  `user_id` int NOT NULL,
  `handicap` decimal(5,1) DEFAULT '0.0',
  `tee_color` varchar(20) DEFAULT 'Branco',
  `category_name` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`group_id`,`user_id`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `group_players_ibfk_1` FOREIGN KEY (`group_id`) REFERENCES `tournament_groups` (`id`) ON DELETE CASCADE,
  CONSTRAINT `group_players_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `handicap_rounds`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `handicap_rounds` (
  `id` int NOT NULL AUTO_INCREMENT,
  `club_id` int NOT NULL,
  `user_id` int NOT NULL,
  `course_id` int NOT NULL,
  `round_date` date NOT NULL,
  `round_type` enum('tournament','training') NOT NULL,
  `round_source_id` int NOT NULL,
  `tee_color` enum('white','black','blue','red','yellow','green') NOT NULL,
  `gender` enum('M','F') NOT NULL,
  `gross_score` int NOT NULL,
  `adjusted_gross` int NOT NULL,
  `course_rating` decimal(4,1) NOT NULL,
  `slope_rating` int NOT NULL,
  `course_par` int NOT NULL,
  `differential` decimal(5,2) NOT NULL,
  `handicap_at_round` decimal(4,1) DEFAULT NULL,
  `is_valid` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_round_source` (`user_id`,`round_type`,`round_source_id`),
  KEY `idx_user_rounds` (`user_id`,`round_date` DESC,`id` DESC),
  KEY `idx_club_rounds` (`club_id`,`round_date` DESC),
  KEY `fk_hround_course` (`course_id`),
  CONSTRAINT `fk_hround_club` FOREIGN KEY (`club_id`) REFERENCES `clubs` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_hround_course` FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_hround_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `holes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `holes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `course_id` int NOT NULL,
  `hole_number` int NOT NULL,
  `par` int NOT NULL,
  `yards_black` int DEFAULT NULL,
  `yards_yellow` int DEFAULT NULL,
  `yards_blue` int DEFAULT NULL,
  `yards_white` int DEFAULT NULL,
  `yards_red` int DEFAULT NULL,
  `image_path` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `course_id` (`course_id`,`hole_number`),
  CONSTRAINT `holes_ibfk_1` FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE,
  CONSTRAINT `holes_chk_1` CHECK ((`hole_number` between 1 and 18))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `inscriptions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `inscriptions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `tournament_id` int NOT NULL,
  `user_id` int NOT NULL,
  `category_id` int DEFAULT NULL,
  `status` enum('PENDING','APPROVED','REJECTED') DEFAULT 'PENDING',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `manual_position` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `tournament_id` (`tournament_id`),
  KEY `user_id` (`user_id`),
  KEY `category_id` (`category_id`),
  CONSTRAINT `inscriptions_ibfk_1` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE,
  CONSTRAINT `inscriptions_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `inscriptions_ibfk_3` FOREIGN KEY (`category_id`) REFERENCES `tournament_categories` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `scores`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `scores` (
  `id` int NOT NULL AUTO_INCREMENT,
  `tournament_id` int NOT NULL,
  `user_id` int DEFAULT NULL,
  `dupla_id` int DEFAULT NULL,
  `entity_ref` int NOT NULL,
  `hole_number` int NOT NULL,
  `round_number` tinyint unsigned NOT NULL DEFAULT '1',
  `strokes` int NOT NULL,
  `result_kind` enum('hio','albatross','eagle','birdie','par','bogey','double_bogey','triple_bogey') DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_score_v2` (`tournament_id`,`entity_ref`,`hole_number`,`round_number`),
  KEY `tournament_id` (`tournament_id`),
  KEY `idx_scores_round` (`tournament_id`,`round_number`),
  KEY `idx_scores_user` (`user_id`),
  KEY `idx_scores_dupla` (`dupla_id`),
  CONSTRAINT `fk_scores_dupla` FOREIGN KEY (`dupla_id`) REFERENCES `tournament_duplas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `scores_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `scores_ibfk_2` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `sponsors`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sponsors` (
  `id` int NOT NULL AUTO_INCREMENT,
  `club_id` int NOT NULL,
  `name` varchar(100) NOT NULL,
  `logo_url` text NOT NULL,
  `link_url` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `tee_bookings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tee_bookings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `club_id` int NOT NULL,
  `course_id` int NOT NULL,
  `user_id` int NOT NULL,
  `booking_date` date NOT NULL,
  `booking_time` time NOT NULL,
  `players_count` int NOT NULL DEFAULT '1',
  `status` enum('pending','confirmed','canceled','no_show') NOT NULL DEFAULT 'pending',
  `notes` varchar(500) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_booking_course` (`course_id`),
  KEY `idx_booking_lookup` (`club_id`,`booking_date`,`booking_time`,`status`),
  KEY `idx_booking_user` (`user_id`,`booking_date`,`status`),
  CONSTRAINT `fk_booking_club` FOREIGN KEY (`club_id`) REFERENCES `clubs` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_booking_course` FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_booking_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `tournament_categories`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tournament_categories` (
  `id` int NOT NULL AUTO_INCREMENT,
  `tournament_id` int NOT NULL,
  `name` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `tournament_id` (`tournament_id`),
  CONSTRAINT `tournament_categories_ibfk_1` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `tournament_dupla_players`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tournament_dupla_players` (
  `dupla_id` int NOT NULL,
  `user_id` int NOT NULL,
  PRIMARY KEY (`dupla_id`,`user_id`),
  KEY `idx_tdp_user` (`user_id`),
  CONSTRAINT `fk_tdp_dupla` FOREIGN KEY (`dupla_id`) REFERENCES `tournament_duplas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tdp_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `tournament_duplas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tournament_duplas` (
  `id` int NOT NULL AUTO_INCREMENT,
  `tournament_id` int NOT NULL,
  `dupla_name` varchar(100) NOT NULL,
  `handicap` decimal(4,1) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_td_tourn` (`tournament_id`),
  CONSTRAINT `fk_td_tourn` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `tournament_groups`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tournament_groups` (
  `id` int NOT NULL AUTO_INCREMENT,
  `tournament_id` int NOT NULL,
  `round_number` tinyint unsigned NOT NULL DEFAULT '1',
  `group_name` varchar(50) DEFAULT NULL,
  `access_code` varchar(10) NOT NULL,
  `starting_hole` int DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `tee_time` time DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `access_code` (`access_code`),
  UNIQUE KEY `uk_tgroup_round_name` (`tournament_id`,`round_number`,`group_name`),
  KEY `tournament_id` (`tournament_id`),
  KEY `idx_tgroup_round` (`tournament_id`,`round_number`),
  CONSTRAINT `tournament_groups_ibfk_1` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `tournament_result_points`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tournament_result_points` (
  `tournament_id` int NOT NULL,
  `result_kind` enum('hio','albatross','eagle','birdie','par','bogey','double_bogey','triple_bogey') NOT NULL,
  `points` int NOT NULL,
  `enabled` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`tournament_id`,`result_kind`),
  CONSTRAINT `fk_trp_tourn` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `tournament_rounds`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tournament_rounds` (
  `id` int NOT NULL AUTO_INCREMENT,
  `tournament_id` int NOT NULL,
  `round_number` tinyint unsigned NOT NULL,
  `round_date` datetime NOT NULL,
  `course_id` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tr_num` (`tournament_id`,`round_number`),
  KEY `fk_tr_course` (`course_id`),
  KEY `idx_tr_tourn` (`tournament_id`,`round_number`),
  CONSTRAINT `fk_tr_course` FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_tr_tourn` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `tournament_scorecard_signatures`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tournament_scorecard_signatures` (
  `id` int NOT NULL AUTO_INCREMENT,
  `tournament_id` int NOT NULL,
  `group_id` int NOT NULL,
  `user_id` int NOT NULL,
  `dupla_id` int DEFAULT NULL,
  `round_number` tinyint unsigned NOT NULL DEFAULT '1',
  `signed_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `invalidated_at` timestamp NULL DEFAULT NULL,
  `invalidated_reason` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_sig` (`tournament_id`,`group_id`,`user_id`,`round_number`),
  KEY `fk_sig_group` (`group_id`),
  KEY `fk_sig_user` (`user_id`),
  KEY `idx_sig_tourn` (`tournament_id`),
  KEY `fk_sig_dupla` (`dupla_id`),
  CONSTRAINT `fk_sig_dupla` FOREIGN KEY (`dupla_id`) REFERENCES `tournament_duplas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sig_group` FOREIGN KEY (`group_id`) REFERENCES `tournament_groups` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sig_tourn` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sig_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `tournament_sponsors`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tournament_sponsors` (
  `id` int NOT NULL AUTO_INCREMENT,
  `tournament_id` int NOT NULL,
  `name` varchar(100) DEFAULT NULL,
  `image_url` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `tournament_id` (`tournament_id`),
  CONSTRAINT `tournament_sponsors_ibfk_1` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `tournaments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tournaments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `course_id` int NOT NULL,
  `start_date` datetime NOT NULL,
  `status` enum('OPEN','concluido') DEFAULT 'OPEN',
  `active_categories` varchar(255) DEFAULT 'ALL',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `description` text,
  `fee` varchar(50) DEFAULT NULL,
  `payment_info` text,
  `pix_key_type` varchar(50) DEFAULT 'Chave Aleatória',
  `whatsapp_contact` varchar(20) DEFAULT NULL,
  `registration_deadline` datetime DEFAULT NULL,
  `categories` varchar(1000) DEFAULT '[]',
  `club_id` int DEFAULT '1',
  `format` enum('shotgun','tee_time') NOT NULL DEFAULT 'shotgun',
  `total_rounds` tinyint unsigned NOT NULL DEFAULT '1',
  `scoring_type` enum('strokes','result_points') NOT NULL DEFAULT 'strokes',
  `modality` enum('individual','doubles') NOT NULL DEFAULT 'individual',
  `ask_handicap` tinyint(1) NOT NULL DEFAULT '1',
  `cover_image_path` varchar(500) DEFAULT NULL,
  `event_summary` varchar(500) DEFAULT NULL,
  `info_content` text,
  `schedule_content` text,
  `prizes_content` text,
  `rules_content` text,
  PRIMARY KEY (`id`),
  KEY `course_id` (`course_id`),
  KEY `fk_tournament_club` (`club_id`),
  CONSTRAINT `fk_tournament_club` FOREIGN KEY (`club_id`) REFERENCES `clubs` (`id`),
  CONSTRAINT `tournaments_ibfk_1` FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `training_groups`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `training_groups` (
  `id` int NOT NULL AUTO_INCREMENT,
  `club_id` int NOT NULL,
  `creator_id` int NOT NULL,
  `course_id` int DEFAULT NULL,
  `group_name` varchar(100) DEFAULT 'Treino',
  `access_code` varchar(10) DEFAULT NULL,
  `starting_hole` int DEFAULT '1',
  `status` varchar(20) DEFAULT 'ativo',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `training_kicks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `training_kicks` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `club_id` int NOT NULL,
  `kicked_by` int NOT NULL,
  `group_id` int NOT NULL,
  `kicked_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `training_participants`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `training_participants` (
  `group_id` int NOT NULL,
  `user_id` int NOT NULL,
  `joined_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `handicap` decimal(4,1) DEFAULT NULL,
  PRIMARY KEY (`group_id`,`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `training_scores`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `training_scores` (
  `id` int NOT NULL AUTO_INCREMENT,
  `group_id` int NOT NULL,
  `user_id` int NOT NULL,
  `hole_number` int NOT NULL,
  `strokes` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_training_score` (`group_id`,`user_id`,`hole_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `training_tables`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `training_tables` (
  `id` int NOT NULL AUTO_INCREMENT,
  `club_id` int NOT NULL,
  `creator_id` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `course_id` int DEFAULT NULL,
  `group_name` varchar(100) DEFAULT 'Treino',
  `access_code` varchar(10) DEFAULT NULL,
  `starting_hole` int DEFAULT '1',
  `status` varchar(20) DEFAULT 'ativo',
  PRIMARY KEY (`id`),
  KEY `idx_club_id` (`club_id`),
  KEY `idx_created_at` (`created_at`),
  KEY `creator_id` (`creator_id`),
  CONSTRAINT `training_tables_ibfk_1` FOREIGN KEY (`club_id`) REFERENCES `clubs` (`id`) ON DELETE CASCADE,
  CONSTRAINT `training_tables_ibfk_2` FOREIGN KEY (`creator_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `user_handicap`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_handicap` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `club_id` int NOT NULL,
  `handicap_index` decimal(4,1) DEFAULT NULL,
  `low_handicap_index` decimal(4,1) DEFAULT NULL,
  `low_hi_date` date DEFAULT NULL,
  `rounds_count` int NOT NULL DEFAULT '0',
  `last_calculated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_club` (`user_id`,`club_id`),
  KEY `fk_uh_club` (`club_id`),
  CONSTRAINT `fk_uh_club` FOREIGN KEY (`club_id`) REFERENCES `clubs` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_uh_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `email` varchar(100) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('ADMIN','PLAYER') DEFAULT 'PLAYER',
  `gender` enum('M','F') NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `reset_password_token` varchar(255) DEFAULT NULL,
  `reset_password_expires` datetime DEFAULT NULL,
  `profile_photo_url` varchar(255) DEFAULT NULL,
  `bio` varchar(150) DEFAULT NULL,
  `instagram_handle` varchar(60) DEFAULT NULL,
  `whatsapp_number` varchar(20) DEFAULT NULL,
  `golf_motivation` varchar(280) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

