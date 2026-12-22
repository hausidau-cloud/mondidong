-- =============================================================================
-- THERMOGUARD IOT - MYSQL 8.0 SCHEMA & EER DIAGRAM DDL
-- Extracted live from Clever Cloud MySQL (8.0.22-13) - DB: bol191hl1ezyl283t0tu
-- Import file này vào MySQL Workbench (File -> Run SQL Script hoặc Reverse Engineer)
-- để tự động sinh sơ đồ EER Diagram với đầy đủ đường nối Foreign Key.
-- =============================================================================

CREATE DATABASE IF NOT EXISTS `thermoguard_iot` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `thermoguard_iot`;

CREATE TABLE `Users` (
  `Id` int NOT NULL AUTO_INCREMENT,
  `Username` longtext NOT NULL,
  `Password` longtext NOT NULL,
  `FullName` longtext NOT NULL,
  `Role` longtext NOT NULL,
  `ApiToken` longtext NULL,
  `TokenExpires` datetime(6) NULL,
  `Phone` varchar(20) NULL,
  `Email` varchar(255) NULL,
  PRIMARY KEY (`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `Stations` (
  `Id` int NOT NULL AUTO_INCREMENT,
  `Name` varchar(255) NOT NULL,
  `Location` varchar(255) NULL,
  `Description` text NULL,
  `RelayLabel` varchar(255) NULL,
  `CreatedAt` varchar(50) NULL,
  PRIMARY KEY (`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `Devices` (
  `Id` int NOT NULL AUTO_INCREMENT,
  `DeviceCode` longtext NOT NULL,
  `ApiKey` longtext NOT NULL,
  `Name` longtext NOT NULL,
  `Profile` longtext NOT NULL,
  `Location` longtext NULL,
  `Description` longtext NULL,
  `RelayLabel` longtext NOT NULL,
  `RelayMode` longtext NOT NULL,
  `RelayState` int NOT NULL,
  `Status` longtext NOT NULL,
  `AirTemp` double NULL,
  `AirHum` double NULL,
  `DewPoint` double NULL,
  `ProbeTemp` double NULL,
  `LightRaw` int NOT NULL,
  `LightPct` int NOT NULL,
  `AirTempMax` double NOT NULL,
  `AirHumMax` double NOT NULL,
  `ProbeTempMin` double NOT NULL,
  `ProbeTempMax` double NOT NULL,
  `DewMargin` double NOT NULL,
  `Hysteresis` double NOT NULL,
  `OffsetAir` double NOT NULL,
  `OffsetProbe` double NOT NULL,
  `OfflineAfter` int NOT NULL,
  `SendInterval` int NOT NULL,
  `Rssi` int NULL,
  `LastSeen` longtext NULL,
  `Firmware` longtext NULL,
  `OledMsg` longtext NULL,
  `Reason` longtext NOT NULL,
  `OpenAlerts` int NOT NULL,
  `LastTs` bigint NOT NULL,
  `LastSeenTime` datetime(6) NULL,
  `StationId` int NULL,
  PRIMARY KEY (`Id`),
  CONSTRAINT `FK_Devices_StationId` FOREIGN KEY (`StationId`) REFERENCES `Stations` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `StationAssignments` (
  `Id` int NOT NULL AUTO_INCREMENT,
  `UserId` int NOT NULL,
  `DeviceId` int NOT NULL,
  `AssignedAt` datetime NULL,
  PRIMARY KEY (`Id`),
  CONSTRAINT `FK_StationAssignments_UserId` FOREIGN KEY (`UserId`) REFERENCES `Users` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `FK_StationAssignments_DeviceId` FOREIGN KEY (`DeviceId`) REFERENCES `Stations` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `Readings` (
  `Id` bigint NOT NULL AUTO_INCREMENT,
  `DeviceId` int NOT NULL,
  `AirTemp` double NULL,
  `AirHum` double NULL,
  `DewPoint` double NULL,
  `ProbeTemp` double NULL,
  `LightPct` int NOT NULL,
  `RelayState` int NOT NULL,
  `Status` longtext NOT NULL,
  `Rssi` int NULL,
  `RecordedAt` longtext NOT NULL,
  PRIMARY KEY (`Id`),
  CONSTRAINT `FK_Readings_DeviceId` FOREIGN KEY (`DeviceId`) REFERENCES `Devices` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `Alerts` (
  `Id` int NOT NULL AUTO_INCREMENT,
  `DeviceId` int NOT NULL,
  `Level` longtext NOT NULL,
  `Type` longtext NOT NULL,
  `Message` longtext NOT NULL,
  `IsResolved` tinyint(1) NOT NULL,
  `CreatedAt` longtext NOT NULL,
  `ResolvedAt` longtext NULL,
  `StationId` int NULL,
  PRIMARY KEY (`Id`),
  CONSTRAINT `FK_Alerts_DeviceId` FOREIGN KEY (`DeviceId`) REFERENCES `Devices` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `FK_Alerts_StationId` FOREIGN KEY (`StationId`) REFERENCES `Stations` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `RelayLogs` (
  `Id` int NOT NULL AUTO_INCREMENT,
  `Action` longtext NOT NULL,
  `Source` longtext NOT NULL,
  `Reason` longtext NOT NULL,
  `FullName` longtext NULL,
  `CreatedAt` longtext NOT NULL,
  `DeviceId` int NULL,
  `StationId` int NULL,
  PRIMARY KEY (`Id`),
  CONSTRAINT `FK_RelayLogs_DeviceId` FOREIGN KEY (`DeviceId`) REFERENCES `Devices` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `FK_RelayLogs_StationId` FOREIGN KEY (`StationId`) REFERENCES `Stations` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `TeamMessages` (
  `Id` int NOT NULL AUTO_INCREMENT,
  `UserId` int NOT NULL,
  `SenderName` varchar(100) NOT NULL,
  `SenderRole` varchar(50) NOT NULL,
  `StationId` int NULL,
  `StationName` varchar(100) NULL,
  `Category` varchar(50) NOT NULL,
  `Content` text NOT NULL,
  `AttachedTelemetry` varchar(255) NULL,
  `CreatedAt` varchar(50) NOT NULL,
  PRIMARY KEY (`Id`),
  CONSTRAINT `FK_TeamMessages_UserId` FOREIGN KEY (`UserId`) REFERENCES `Users` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `FK_TeamMessages_StationId` FOREIGN KEY (`StationId`) REFERENCES `Stations` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `PushDeviceTokens` (
  `Token` varchar(512) NOT NULL,
  `UserId` int NOT NULL,
  `UpdatedAt` varchar(50) NULL,
  PRIMARY KEY (`Token`),
  CONSTRAINT `FK_PushDeviceTokens_UserId` FOREIGN KEY (`UserId`) REFERENCES `Users` (`Id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `PushConfigs` (
  `ConfigKey` varchar(64) NOT NULL,
  `ConfigValue` text NOT NULL,
  `UpdatedAt` varchar(50) NULL,
  PRIMARY KEY (`ConfigKey`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
