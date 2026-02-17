$ErrorActionPreference = "Stop"
$rootDir = $PSScriptRoot
$dataDir = Join-Path $rootDir "data"
$outputFile = Join-Path $rootDir "dashboard\data.js"

$files = @{
    "GDP" = "API_NY.GDP.MKTP.CD_DS2_en_csv_v2_155.csv"
    "LifeExpectancy" = "API_SP.DYN.LE00.IN_DS2_en_csv_v2_215.csv"
    "Literacy" = "API_SE.ADT.LITR.ZS_DS2_en_csv_v2_250.csv"
    "Population" = "API_SP.POP.TOTL_DS2_en_csv_v2_40826.csv"
    "Electricity" = "API_EG.ELC.ACCS.ZS_DS2_en_csv_v2_63.csv"
    "ElectricityUrban" = "API_EG.ELC.ACCS.UR.ZS_DS2_en_csv_v2_54.csv"
    "ElectricityRural" = "API_EG.ELC.ACCS.RU.ZS_DS2_en_csv_v2_58.csv"
}

$masterData = @{}

# 1. Load Metadata (using GDP metadata file as base)
Write-Host "Loading Metadata..."
$metaFile = Join-Path $dataDir "Metadata_Country_API_NY.GDP.MKTP.CD_DS2_en_csv_v2_155.csv"
$metadata = Import-Csv $metaFile
foreach ($row in $metadata) {
    if (-not [string]::IsNullOrWhiteSpace($row."Country Code")) {
        $masterData[$row."Country Code"] = @{
            "CountryCode" = $row."Country Code"
            "CountryName" = $row."TableName" # Use TableName usually cleaner
            "Region" = $row."Region"
            "IncomeGroup" = $row."IncomeGroup"
            "Data" = @{}
        }
    }
}

# 2. Process Indicators
foreach ($key in $files.Keys) {
    $filename = $files[$key]
    $path = Join-Path $dataDir $filename
    Write-Host "Processing $key from $filename..."
    
    # Skip first 4 lines of WDI CSVs
    $csvData = Get-Content $path | Select-Object -Skip 4 | ConvertFrom-Csv

    foreach ($row in $csvData) {
        $code = $row."Country Code"
        if ($masterData.ContainsKey($code)) {
            # Iterate through years columns (1960..2024)
            # We will just grab 1990 to 2024 to save space/time if needed, but let's try 1990+
            $years = 1990..2024
            foreach ($year in $years) {
                $yStr = $year.ToString()
                if ($row | Get-Member -Name $yStr) {
                    $val = $row.$yStr
                    if (-not [string]::IsNullOrWhiteSpace($val)) {
                        if (-not $masterData[$code]["Data"].ContainsKey($yStr)) {
                            $masterData[$code]["Data"][$yStr] = @{}
                        }
                        # Attempt to convert to double
                        try {
                            $masterData[$code]["Data"][$yStr][$key] = [double]$val
                        } catch {
                            $masterData[$code]["Data"][$yStr][$key] = $val
                        }
                    }
                }
            }
        }
    }
}

# 3. Convert to simple array for frontend
Write-Host "Converting to Output Format..."
$outputList = @()
foreach ($code in $masterData.Keys) {
    # Only add if we have any data
    if ($masterData[$code]["Data"].Count -gt 0) {
        # Flatten structure slightly for easier usage?
        # Actually keeping it hierarchical by year is good for time-series
        $outputList += $masterData[$code]
    }
}

$json = $outputList | ConvertTo-Json -Depth 4 -Compress
$jsContent = "window.DASHBOARD_DATA = $json;"
Set-Content -Path $outputFile -Value $jsContent -Encoding UTF8
Write-Host "Done! Saved to $outputFile"
